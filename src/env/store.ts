/**
 * Metamorphosis state: which interpreters exist and which one is selected.
 *
 * CONTRACT (other modules import these; keep the signatures):
 * - `selectedInterpreter()` is the absolute path the spawn controller runs.
 * - `refreshInterpreters(brood)` rediscovers candidates when the brood changes.
 *
 * The selection is remembered per brood under the setting `interpreter:<brood>`.
 */
import { createSignal } from "solid-js";

import { isMac } from "../app/keybindings";
import { brood } from "../app/state";
import { croakToast } from "../app/toast";
import {
  chooseInterpreter,
  fallbackInterpreter,
  isPythonAlias,
  pythonLocations,
  usableSaved,
} from "./choose";
import {
  baseName,
  discoverInterpreters,
  getSetting,
  isDirectory,
  joinPath,
  pathExists,
  pickFile,
  pickFolder,
  probeInterpreter,
  probeMl,
  setSetting,
  sysMemory,
  uvPath,
  which,
  type Candidate,
  type CandidateSource,
  type MemoryInfo,
  type MlInfo,
  type PythonInfo,
} from "../ipc";

const [candidates, setCandidates] = createSignal<readonly Candidate[]>([]);
const [selectedInterpreter, setSelectedInterpreter] = createSignal<string | null>(null);
const [interpreterInfo, setInterpreterInfo] = createSignal<PythonInfo | null>(null);
const [uvAvailable, setUvAvailable] = createSignal<string | null>(null);
const [refreshing, setRefreshing] = createSignal(false);
const [envError, setEnvError] = createSignal<string | null>(null);
const [metamorphosisOpen, setMetamorphosisOpen] = createSignal(false);
const [mlInfo, setMlInfo] = createSignal<MlInfo | null>(null);
const [mlProbing, setMlProbing] = createSignal(false);
const [mlError, setMlError] = createSignal<string | null>(null);
const [memory, setMemory] = createSignal<MemoryInfo | null>(null);
/** Set when the selection is the operating system's own Python. */
const [interpreterWarning, setInterpreterWarning] = createSignal<string | null>(null);

export {
  candidates,
  setCandidates,
  selectedInterpreter,
  setSelectedInterpreter,
  interpreterInfo,
  setInterpreterInfo,
  uvAvailable,
  refreshing,
  envError,
  metamorphosisOpen,
  setMetamorphosisOpen,
  mlInfo,
  mlProbing,
  mlError,
  memory,
  interpreterWarning,
  setEnvError,
};

function settingKey(root: string | null): string {
  return `interpreter:${root ?? ""}`;
}

export const SOURCE_LABELS: Record<CandidateSource, string> = {
  broodVenv: ".venv",
  uv: "uv",
  uvManaged: "uv-managed",
  homebrew: "Homebrew",
  pyenv: "pyenv",
  pythonOrg: "python.org",
  path: "PATH",
  system: "system",
  custom: "chosen",
};

/** Does the open project have its own virtual environment? */
export function projectHasVenv(): boolean {
  return candidates().some((c) => c.source === "broodVenv");
}

/** The candidate record for the current selection, if it is one. */
export function selectedCandidate(): Candidate | null {
  const path = selectedInterpreter();
  return candidates().find((c) => c.path === path) ?? null;
}

/** Counts refreshes, so an answer that arrives late can be told apart. */
let refreshCount = 0;

export async function refreshInterpreters(root: string | null): Promise<void> {
  const mine = ++refreshCount;
  setRefreshing(true);
  setEnvError(null);
  try {
    const [found, uv] = await Promise.all([discoverInterpreters(root), uvPath()]);
    const saved = usableSaved(await getSetting<string | null>(settingKey(root), null));
    // At start-up this runs twice: once with no project, then for the
    // restored project. Whichever finished last used to win, and when that
    // was the no-project answer it wiped the project's .venv and the saved
    // choice. Only the latest request may apply its answer.
    if (mine !== refreshCount) return;
    setUvAvailable(uv);
    // A remembered interpreter SPAWN would not discover (browsed to by the
    // user) stays available as long as it still exists.
    const list = [...found];
    if (saved && !list.some((c) => c.path === saved) && (await pathExists(saved))) {
      list.push({ path: saved, source: "custom" });
    }
    // A saved alias may now be owned by App Installer. Validate before
    // publishing it to Run, even when it came from an external discovery tool.
    const verified = new Map<string, PythonInfo>();
    for (const { path } of list) {
      if (!isPythonAlias(path)) continue;
      try {
        verified.set(path, await probeInterpreter(path));
      } catch {
        if (mine === refreshCount && saved === path)
          croakToast(
            "The saved Windows Python shortcut is unavailable. Choose an installed Python.",
          );
      }
    }
    if (mine !== refreshCount) return;
    const available = list.filter(({ path }) => !isPythonAlias(path) || verified.has(path));
    setCandidates(available);
    const choice = chooseInterpreter(available, saved);
    await selectInterpreter(choice.path, false, verified.get(choice.path ?? ""));
  } catch (err) {
    if (mine === refreshCount) setEnvError(describe(err));
  } finally {
    if (mine === refreshCount) setRefreshing(false);
  }
}

/**
 * The Python to start a run with. Normally the selected one. If that file is
 * not there any more (an environment was deleted, a saved path is stale),
 * fall back to the project's own environment, then to python3 on PATH, and
 * report the switch so the run does not fail on a path nobody can see.
 */
export async function runnableInterpreter(): Promise<{
  path: string | null;
  note: string | null;
}> {
  const selected = selectedInterpreter();
  if (!selected) return { path: null, note: null };
  if (await pathExists(selected).catch(() => true)) return { path: selected, note: null };
  const onPath = await Promise.all(
    [which("python3"), which("python")].map((p) => p.catch(() => null)),
  );
  const fallback = fallbackInterpreter(selected, candidates(), onPath);
  if (!fallback) return { path: selected, note: null };
  await selectInterpreter(fallback, false);
  return {
    path: fallback,
    note: `The selected Python (${selected}) could not be found, so this run uses ${fallback} instead. Click the Python version at the bottom right to choose another.`,
  };
}

/**
 * On a Mac the user picks a folder, not the Python file. An environment's
 * `bin/python` is a link to the Python it was made from, and the Mac's file
 * picker follows links before handing the path over: SPAWN would run the
 * shared Python, without the environment's packages.
 */
export const picksPythonFolder = (): boolean => isMac();

async function pythonInFolder(folder: string): Promise<string | null> {
  const environment =
    (await pathExists(joinPath(folder, "pyvenv.cfg"))) ||
    (await pathExists(joinPath(folder, "conda-meta")));
  for (const place of pythonLocations(environment, baseName(folder) === "bin")) {
    const path = joinPath(folder, place);
    // A project can have a folder called "python"; that is not one.
    if ((await pathExists(path)) && !(await isDirectory(path))) return path;
  }
  return null;
}

/** Let the user point at any interpreter, e.g. a venv outside the brood. */
export async function browseInterpreter(): Promise<void> {
  const root = brood();
  const before = selectedInterpreter();
  let picked: string | null = null;
  let info: PythonInfo;
  try {
    if (picksPythonFolder()) {
      const folder = await pickFolder();
      if (!folder) return;
      picked = await pythonInFolder(folder);
      if (!picked) {
        croakToast(
          `SPAWN found no Python in ${baseName(folder)}. Choose a project containing .venv, an environment folder, or Python’s bin folder.`,
        );
        return;
      }
    } else {
      picked = await pickFile(undefined, "interpreter");
      if (!picked) return;
    }
    // Check the chosen path before publishing it to Run, Check, the console
    // and code help. Preserve the link path even if Python reports its target.
    if (root !== brood() || before !== selectedInterpreter()) return;
    info = await probeInterpreter(picked);
  } catch (err) {
    croakToast(
      `Could not use ${picked ?? "that selection"}. Your Python choice is unchanged. ${describe(err)}`,
    );
    return;
  }
  if (root !== brood() || before !== selectedInterpreter()) return;
  if (!candidates().some((c) => c.path === picked)) {
    setCandidates([...candidates(), { path: picked, source: "custom" }]);
  }
  await selectInterpreter(picked, true, info);
}

/** Pick an interpreter; reuse a successful browse probe when available. */
export async function selectInterpreter(
  path: string | null,
  persist = true,
  verified?: PythonInfo,
): Promise<void> {
  setEnvError(null);
  setSelectedInterpreter(path);
  setInterpreterInfo(null);
  const picked = candidates().find((c) => c.path === path) ?? null;
  setInterpreterWarning(picked ? chooseInterpreter([picked], path).warning : null);
  if (persist) await setSetting(settingKey(brood()), path);
  if (!path) {
    setMlInfo(null);
    return;
  }
  try {
    const info = verified ?? (await probeInterpreter(path));
    // Ignore a late answer if the user has already moved on.
    if (selectedInterpreter() === path) setInterpreterInfo(info);
  } catch (err) {
    if (selectedInterpreter() === path) setEnvError(describe(err));
  }
  void refreshMlInfo();
}

/**
 * Ask the selected interpreter about numpy, pandas, torch, jax and its device.
 * Slow (imports torch) so it runs in the background; a failure is shown in the
 * chrome, never thrown at the caller.
 */
export async function refreshMlInfo(): Promise<void> {
  const path = selectedInterpreter();
  if (!path) {
    setMlInfo(null);
    return;
  }
  setMlProbing(true);
  setMlError(null);
  try {
    const info = await probeMl(path);
    if (selectedInterpreter() === path) setMlInfo(info);
  } catch (err) {
    if (selectedInterpreter() === path) {
      setMlInfo(null);
      setMlError(describe(err));
    }
  } finally {
    setMlProbing(false);
  }
}

const MEMORY_POLL_MS = 5000;

export async function refreshMemory(): Promise<void> {
  try {
    setMemory(await sysMemory());
  } catch {
    setMemory(null);
  }
}

/** Poll system memory while the window is visible. Returns a stop function. */
export function startMemoryPolling(): () => void {
  const tick = () => {
    if (document.visibilityState === "visible") void refreshMemory();
  };
  tick();
  const timer = setInterval(tick, MEMORY_POLL_MS);
  document.addEventListener("visibilitychange", tick);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}

export function toggleMetamorphosis(open?: boolean): void {
  setMetamorphosisOpen(open ?? !metamorphosisOpen());
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
