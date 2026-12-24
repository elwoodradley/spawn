/**
 * The spawn controller: runs the active file as a child process and feeds
 * its output to the output panel.
 *
 * CONTRACT (other modules import these; keep the signatures):
 * - `spawnStatus()` is "idle" or "running".
 * - `spawnFile(path)` saves dirty documents, then runs `path` with the
 *   selected interpreter, unbuffered, in the working directory the project
 *   settings resolve (the file's own folder by default).
 * - `stopSpawn()` kills the running child.
 *
 * Python runs with `-u` and PYTHONUNBUFFERED so prompts from input() reach
 * the panel before the program blocks waiting for the answer.
 */
import { invoke } from "@tauri-apps/api/core";
import { createSignal } from "solid-js";

import { setOutputVisible } from "../app/layout";
import { resolveWorkingDirectory } from "../app/project";
import { settings, type RunPattern } from "../app/settings";
import { isDirty, saveAllDirty } from "../editor/documents";
import { activeView } from "../editor/view";
import { runnableInterpreter } from "../env/store";
import {
  baseName,
  notify,
  readText,
  runSupportDir,
  spawnProcess,
  type ProcEvent,
  type ProcHandle,
} from "../ipc";
import { poolStatus } from "../pool/client";
import { freshLabel } from "../pool/labels";
import { currentTheme } from "../theme/store";
import { FigureStream } from "./figures";
import { MetricsModel } from "./metrics";
import { brood } from "../app/state";
import { appendProjectRun } from "./runStore";
import { makeRunRecord, recordRun, type RunLaunch, type RunSnapshot } from "./runHistory";
import { OutputModel } from "./output";

export type SpawnStatus = "idle" | "running";
export type SpawnOutcome = "none" | "ok" | "croak" | "stopped";

export interface SpawnCommand {
  program: string;
  args: string[];
  cwd: string;
}

/**
 * Draw on the next frame. A hidden or minimised window gets no frames, and
 * output must still be taken in then (Rust waits for each batch to be
 * acknowledged), so a timer backs the frame up. `flush` is safe to call twice.
 */
const HIDDEN_FLUSH_MS = 250;
const schedule = (flush: () => void) => {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(flush);
  setTimeout(flush, typeof requestAnimationFrame === "function" ? HIDDEN_FLUSH_MS : 16);
};

/** Everything the output panel renders. */
/**
 * How long an unfinished line must sit still before it is treated as a
 * question from input(). Long enough that `print("Loading", end="")` and
 * output cut mid-line never flash an answer box; short enough not to notice.
 */
const PROMPT_QUIET_MS = 150;
const promptDelay = (confirm: () => void) => {
  const timer = setTimeout(confirm, PROMPT_QUIET_MS);
  return () => clearTimeout(timer);
};

export const output = new OutputModel({ schedule, promptDelay });
/** Series, progress and rate scraped from the same output, for the run panel. */
export const metrics = new MetricsModel();

/** Hand the user's extra metric patterns (settings `run.patterns`) to the parser. */
export function applyRunPatterns(patterns: readonly RunPattern[]): void {
  metrics.setPatterns(patterns.map((p) => ({ name: p.name, regex: p.regex })));
}

const [spawnStatus, setSpawnStatus] = createSignal<SpawnStatus>("idle");
const [spawnCommand, setSpawnCommand] = createSignal<SpawnCommand | null>(null);
// The last file run still owns its metrics and history while the console
// writes to the same transcript. Keep its command out of the cell header.
type OutputSource = { file: string | null; label: string };
const [outputSource, setOutputSource] = createSignal<OutputSource | null>(null);
export { outputSource };

export function outputFilename(): string {
  const source = outputSource();
  const file = source ? source.file : spawnCommand()?.args.at(-1);
  return (file ? baseName(file).replace(/\.pyw?$/i, "") : "run") + "-output.txt";
}

function outputBusy(): boolean {
  return (
    starting ||
    spawnStatus() === "running" ||
    poolStatus() === "starting" ||
    poolStatus() === "busy"
  );
}

export function clearOutput(): void {
  output.clear();
  // Keep metrics and recorded runs. A live writer still owns its next line.
  if (!outputBusy()) setOutputSource({ file: null, label: "" });
}

export function beginConsoleOutput(file: string | null): void {
  setOutputSource({ file, label: "Interactive Console" });
}

export function resetExampleOutput(): void {
  if (outputBusy()) return;
  output.clear();
  setOutputSource(null);
  setSpawnCommand(null);
  setExitCode(null);
  setElapsedMs(0);
  setOutcome("none");
  setChartsShown(0);
  metrics.reset();
}

const [elapsedMs, setElapsedMs] = createSignal(0);
const [exitCode, setExitCode] = createSignal<number | null>(null);
const [outcome, setOutcome] = createSignal<SpawnOutcome>("none");
/** How many charts the current (or last) run has put in the Output tab. */
const [chartsShown, setChartsShown] = createSignal(0);
export { chartsShown };
/** Bumped when the answer box should take focus (the "answer the program" command). */
const [stdinFocusTick, setStdinFocusTick] = createSignal(0);

export { spawnStatus, setSpawnStatus, spawnCommand, elapsedMs, exitCode, outcome, stdinFocusTick };

let handle: ProcHandle | null = null;
/** True from the moment a run is asked for until it is running or abandoned. */
let starting = false;
let stoppedByUser = false;
let startedAt = 0;
let runProject: string | null = null;
/** Charts the running program shows, taken out of its stdout. */
let figures = new FigureStream();
/** Whether the running program has written anything yet. */
let printedAnything = false;

/** When the current (or last) run began, in wall-clock ms. */
export function runStartedAt(): number {
  return startedAt;
}
let timer: ReturnType<typeof setInterval> | null = null;

export async function spawnFile(path: string): Promise<void> {
  // `starting` covers the awaits before the status flips, so a second F5
  // (or F5 plus the Run button) cannot start a second process.
  if (starting || spawnStatus() === "running") {
    output.system("A run is already in progress. Stop it first.");
    return;
  }
  starting = true;
  runProject = brood();
  try {
    await startRun(path);
  } finally {
    starting = false;
  }
}

async function startRun(path: string): Promise<void> {
  // A run with the results hidden would look like nothing happened.
  setOutputVisible(true);
  if (settings().spawn.saveBeforeSpawn) await saveAllDirty();
  if (settings().spawn.clearOutputOnSpawn) output.clear();

  const { path: program, note } = await runnableInterpreter();
  if (!program) {
    setOutputSource({ file: path, label: "No Python selected" });
    output.append(
      "croak",
      "SPAWN does not know which Python to use yet. Click the Python version at the bottom right to choose one.\n",
    );
    return;
  }

  const cwd = resolveWorkingDirectory(path);
  const command: SpawnCommand = { program, args: ["-u", path], cwd };
  launch = { path, python: program, cwd, args: [...command.args] };
  // Python reads the file from disk, so the saved file is what this run is.
  // With "Save all files before running" off (or a save that failed) the
  // editor can hold changes this run does not include.
  ranSavedVersion = isDirty(path);
  snapshot = await takeSnapshot(launch);
  setOutputSource(null);
  setSpawnCommand(command);
  setExitCode(null);
  setOutcome("none");
  metrics.reset();
  // The full command and folder are in the header's tooltip for whoever
  // needs them; the first line of a run only has to say that it started.
  // It also says what a Run is: a new Python that knows nothing from before.
  output.beginBlock(freshLabel("Run", baseName(path)), "fresh");
  if (ranSavedVersion) {
    output.system(
      `This run used the last saved version of ${baseName(path)}; your unsaved changes were not run.`,
      "warn",
    );
  }
  if (note) output.system(note, "warn");

  stoppedByUser = false;
  printedAnything = false;
  figures = new FigureStream();
  setChartsShown(0);
  setSpawnStatus("running");
  startTimer();

  let started: ProcHandle;
  try {
    started = await spawnProcess(
      {
        ...command,
        env: { PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8", ...(await chartEnv()) },
        flowControl: true,
        pythonPath: (await chartSupport()) ?? undefined,
      },
      onEvent,
    );
  } catch (err) {
    finish(
      null,
      null,
      `Could not start Python (${program}): ${describe(err)}\nClick the Python version at the bottom right to choose a different one.`,
    );
    return;
  }
  // A program that exits at once can deliver its exit event before the id
  // arrives; then the run is already over and there is nothing to hold on to.
  if (spawnStatus() !== "running") return;
  handle = started;
  if (stoppedByUser) await kill(started);
}

/**
 * Where SPAWN's matplotlib backend lives, or null when it could not be
 * written (then charts open in their own window, as plain Python does).
 */
async function chartSupport(): Promise<string | null> {
  try {
    return await runSupportDir();
  } catch {
    return null;
  }
}

/**
 * Make `plt.show()` draw into the results instead of opening a window that
 * the run then waits on. The colours are the theme's, as in the console.
 */
async function chartEnv(): Promise<Record<string, string>> {
  if ((await chartSupport()) === null) return {};
  return {
    MPLBACKEND: "module://spawn_run_backend",
    SPAWN_PLOT_THEME: JSON.stringify(currentTheme().plot),
  };
}

export async function stopSpawn(): Promise<void> {
  // Once asked, a second press has nothing to add. Before the handle exists
  // (the process is still being started) the request is remembered and the
  // child is killed as soon as its handle arrives.
  if (spawnStatus() !== "running" || stoppedByUser) return;
  stoppedByUser = true;
  output.system("Stopping…");
  if (handle) await kill(handle);
}

async function kill(target: ProcHandle): Promise<void> {
  try {
    await target.kill();
  } catch (err) {
    stoppedByUser = false;
    output.append("croak", `Could not stop the program: ${describe(err)}\n`);
  }
}

/** Where stdin goes when no spawn is running: the pool, if one is up. */
let stdinFallback: (() => number | null) | null = null;
export function setStdinFallback(fn: (() => number | null) | null): void {
  stdinFallback = fn;
}

/** Send one line to the child's stdin and echo it in the panel. */
export async function writeStdin(text: string): Promise<void> {
  const target = handle ?? poolStdinHandle();
  if (!target) return;
  output.append("stdin", `${text}\n`);
  try {
    await target.write(`${text}\n`);
  } catch (err) {
    output.append("croak", `Could not send your answer to the program: ${describe(err)}\n`);
  }
}

function poolStdinHandle(): Pick<ProcHandle, "write" | "closeStdin"> | null {
  const id = stdinFallback?.();
  if (id === null || id === undefined) return null;
  return {
    write: (data) => invoke("proc_write", { id, data }),
    closeStdin: () => invoke("proc_close_stdin", { id }),
  };
}

/** Send EOF; input() in the child raises EOFError from here on. */
export async function closeStdin(): Promise<void> {
  const target = handle ?? poolStdinHandle();
  if (!target) return;
  output.system("No more input will be sent to the program.");
  try {
    await target.closeStdin();
  } catch (err) {
    output.append("croak", `Could not close the program's input: ${describe(err)}\n`);
  }
}

export function requestStdinFocus(): void {
  setStdinFocusTick((t) => t + 1);
}

function onEvent(event: ProcEvent, ack: () => void): void {
  switch (event.kind) {
    case "started":
      break;
    case "stdout":
      printedAnything = true;
      for (const piece of figures.push(event.text)) {
        if ("figure" in piece) {
          output.appendRich(piece.figure, 0);
          setChartsShown((n) => n + 1);
        } else {
          output.append("stdout", piece.text);
          metrics.feed(piece.text);
        }
      }
      output.whenFlushed(ack);
      break;
    case "stderr":
      printedAnything = true;
      output.append(event.kind, event.text);
      metrics.feed(event.text);
      // Ask for the next batch only once this one is drawn: a program that
      // prints faster than the screen can show is slowed down, not queued.
      output.whenFlushed(ack);
      break;
    case "croak":
      output.append("croak", `${event.message}\n`);
      break;
    case "exit":
      finish(event.code, event.signal);
      break;
  }
}

function finish(code: number | null, signal: number | null, failure?: string): void {
  stopTimer();
  const rest = figures.end();
  if (rest) output.append("stdout", rest);
  metrics.flush();
  handle = null;
  setSpawnStatus("idle");
  setExitCode(code);
  const seconds = (elapsedMs() / 1000).toFixed(1);

  if (failure !== undefined) {
    setOutcome("croak");
    output.append("croak", `${failure}\n`);
  } else if (stoppedByUser) {
    setOutcome("stopped");
    output.system(`Stopped after ${seconds}s`, "warn");
  } else if (code === 0) {
    setOutcome("ok");
    // The most common first-week puzzle: the program ran, and nothing showed.
    if (!printedAnything) {
      output.system("Your program ran without printing anything. Use print(...) to show a result.");
    }
    output.system(`Finished in ${seconds}s`, "ok");
  } else {
    setOutcome("croak");
    output.system(`Ended with an error after ${seconds}s${endedHow(code, signal)}`, "error");
  }
  returnFocusToEditor();
  notifyIfAway(code, seconds);
  snapshotRun();
}

/**
 * What to add to "Ended with an error". An ordinary Python error exits with
 * code 1, and the traceback above already says what went wrong, so the
 * number is noise there. Anything else is worth a few words.
 */
export function endedHow(code: number | null, signal: number | null): string {
  if (code === 1) return "";
  if (code !== null) return ` (exit code ${code})`;
  // 9 is what the system sends when it runs out of memory.
  if (signal === 9) return " (the system ended the program, often because it ran out of memory)";
  return " (the system ended the program)";
}

/**
 * The answer box disappears with the run. If the keyboard was in it (or
 * nowhere), put it back in the code, so the next keystroke is not lost.
 */
function returnFocusToEditor(): void {
  if (typeof document === "undefined") return;
  const active = document.activeElement;
  const lost = active === null || active === document.body;
  if (lost || active.closest(".sp-output__stdin")) activeView()?.focus();
}

/** Keep this run's curves so the next run can be compared against it. */
function snapshotRun(): void {
  const ran = spawnCommand();
  const kind = outcome();
  if (!ran || kind === "none") return;
  const run: Parameters<typeof recordRun>[0] = {
    startedAt,
    file: baseName(ran.args[ran.args.length - 1] ?? ""),
    command: `${baseName(ran.program)} ${ran.args.map(baseName).join(" ")}`,
    durationMs: elapsedMs(),
    outcome: kind,
    series: metrics.series,
    snapshot: snapshot ?? undefined,
    launch: launch ?? undefined,
    ...(ranSavedVersion ? { ranSavedVersion: true } : {}),
    exitCode: exitCode(),
    xUnit: metrics.xUnit(),
  };
  const keep = settings().run.keepRuns;
  if (runProject === brood()) recordRun(run, keep);
  else if (runProject && keep > 0) void appendProjectRun(runProject, makeRunRecord(run), keep);
}

/** How the current (or last) run was started. */
let launch: RunLaunch | null = null;
/** The saved file that run started from; null when it could not be read. */
let snapshot: RunSnapshot | null = null;
/** True when the editor held unsaved changes to the file that the run did not include. */
let ranSavedVersion = false;

/**
 * The file as it is on disk at launch: that is what Python runs. The editor's
 * text is deliberately not used, because unsaved changes are not run. A file
 * that cannot be read leaves the code unavailable rather than guessed.
 */
async function takeSnapshot(from: RunLaunch): Promise<RunSnapshot | null> {
  try {
    return { ...from, code: await readText(from.path) };
  } catch {
    return null;
  }
}

/** A desktop notification when a spawn ends while the user is elsewhere. */
function notifyIfAway(code: number | null, seconds: string): void {
  if (!settings().spawn.notifyWhenDone || document.hasFocus()) return;
  const ran = spawnCommand();
  const file = ran ? baseName(ran.args[ran.args.length - 1] ?? "") : "run";
  const what =
    outcome() === "ok"
      ? `finished in ${seconds}s`
      : outcome() === "stopped"
        ? `was stopped after ${seconds}s`
        : `ended with an error after ${seconds}s${endedHow(code, null)}`;
  void notify("SPAWN", `${file} ${what}`);
}

function startTimer(): void {
  startedAt = Date.now();
  setElapsedMs(0);
  timer = setInterval(() => setElapsedMs(Date.now() - startedAt), 100);
}

function stopTimer(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
  setElapsedMs(Date.now() - startedAt);
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
