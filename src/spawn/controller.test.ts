// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ProcEvent, ProcHandle, SpawnRequest } from "../ipc";

interface FakeChild {
  request: SpawnRequest;
  emit: (event: ProcEvent) => void;
  kills: number;
  /** How often the controller asked for the next batch of output. */
  acks: number;
  /** Resolve the pending spawnProcess call with this child's handle. */
  resolve: () => void;
}

const children: FakeChild[] = [];
/** The file as saved, and the same file as it stands in the editor. */
const disk: { text: string | null } = { text: "print('hi')\n" };
const editor: { text: string | null; dirty: boolean } = { text: null, dirty: false };

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("../ipc", () => ({
  baseName: (p: string) => p.split(/[\\/]/).pop() ?? p,
  notify: vi.fn(() => Promise.resolve()),
  // What is on disk. `null` stands for a file that cannot be read.
  readText: vi.fn(() =>
    disk.text === null ? Promise.reject(new Error("gone")) : Promise.resolve(disk.text),
  ),
  runSupportDir: vi.fn(() => Promise.resolve("/cache/run")),
  getSetting: vi.fn((_key: string, fallback: unknown) => Promise.resolve(fallback)),
  setSetting: vi.fn(() => Promise.resolve()),
  spawnProcess: (
    request: SpawnRequest,
    onEvent: (e: ProcEvent, ack: () => void) => void,
  ): Promise<ProcHandle> =>
    new Promise((resolve) => {
      const child: FakeChild = {
        request,
        emit: (event) => onEvent(event, () => child.acks++),
        kills: 0,
        acks: 0,
        resolve: () =>
          resolve({
            id: children.length,
            write: () => Promise.resolve(),
            closeStdin: () => Promise.resolve(),
            kill: () => {
              child.kills++;
              child.emit({ kind: "exit", code: null, signal: 9 });
              return Promise.resolve();
            },
          }),
      };
      children.push(child);
    }),
}));
vi.mock("../editor/documents", () => ({
  documentText: () => editor.text,
  isDirty: () => editor.dirty,
  saveAllDirty: () => new Promise((resolve) => setTimeout(resolve, 5)),
}));
let available = true;
const pythonNote: { value: string | null } = { value: null };
vi.mock("../env/store", () => ({
  runnableInterpreter: () =>
    Promise.resolve({ path: available ? "/venv/bin/python" : null, note: pythonNote.value }),
}));
vi.mock("../app/project", () => ({ resolveWorkingDirectory: () => "/proj" }));
vi.mock(import("./runHistory"), async (original) => ({
  ...(await original()),
  recordRun: vi.fn(),
}));
vi.mock("./runStore", () => ({ appendProjectRun: vi.fn() }));
vi.mock("../theme/store", () => ({
  currentTheme: () => ({
    plot: { background: "#000", foreground: "#fff", grid: "#333", series: [] },
  }),
}));

const { endedHow, outcome, output, spawnFile, spawnStatus, stopSpawn } =
  await import("./controller");
const { recordRun } = await import("./runHistory");
const { updateSettings } = await import("../app/settings");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function untilSpawned(count: number): Promise<void> {
  for (let i = 0; i < 50 && children.length < count; i++) await tick();
}

beforeEach(() => {
  children.length = 0;
  disk.text = "print('hi')\n";
  editor.text = null;
  editor.dirty = false;
  vi.mocked(recordRun).mockClear();
});

describe("run controller", () => {
  it("separates console attribution from the recorded file run and resets a new lesson", async () => {
    const {
      beginConsoleOutput,
      outputSource,
      resetExampleOutput,
      spawnCommand,
      elapsedMs,
      exitCode,
    } = await import("./controller");
    const run = spawnFile("/proj/a.py");
    await untilSpawned(1);
    children[0]?.resolve();
    await run;
    resetExampleOutput();
    expect(spawnCommand()?.args).toContain("/proj/a.py");
    children[0]?.emit({ kind: "exit", code: 0, signal: null });
    expect(outcome()).toBe("ok");
    beginConsoleOutput("/proj/cell.py");
    expect(outputSource()?.file).toBe("/proj/cell.py");
    output.flush();
    expect(output.text()).toContain("a.py");
    resetExampleOutput();
    expect(output.text()).toBe("");
    expect(outputSource()).toBeNull();
    expect(spawnCommand()).toBeNull();
    expect(exitCode()).toBeNull();
    expect(elapsedMs()).toBe(0);
    expect(outcome()).toBe("none");
    expect(recordRun).toHaveBeenCalledOnce();
  });

  it("tracks cell, clear, missing Python and the next real run independently", async () => {
    const {
      beginConsoleOutput,
      clearOutput,
      outputSource,
      outputFilename,
      resetExampleOutput,
      spawnCommand,
    } = await import("./controller");
    const { setPoolStatus } = await import("../pool/client");
    beginConsoleOutput("/proj/B.py");
    output.append("stdout", "42\n");
    output.flush();
    for (const state of ["starting", "busy"] as const) {
      setPoolStatus(state);
      resetExampleOutput();
      expect(output.text()).toContain("42");
      expect(outputFilename()).toBe("B-output.txt");
      expect(outputSource()?.label).toBe("Interactive Console");
    }
    setPoolStatus("idle");
    clearOutput();
    expect(output.text()).toBe("");
    expect(outputFilename()).toBe("run-output.txt");
    expect(outputSource()?.label).toBe("");
    beginConsoleOutput("/proj/B.py");
    available = false;
    try {
      await spawnFile("/proj/失敗.py");
    } finally {
      available = true;
    }
    expect(outputSource()?.label).toBe("No Python selected");
    expect(outputFilename()).toBe("失敗-output.txt");
    expect(children).toHaveLength(0);
    expect(recordRun).not.toHaveBeenCalled();
    beginConsoleOutput("/proj/B.py");
    const run = spawnFile("/proj/A.py");
    await untilSpawned(1);
    children[0]?.resolve();
    await run;
    expect(outputSource()).toBeNull();
    expect(outputFilename()).toBe("A-output.txt");
    expect(spawnCommand()?.args).toContain("/proj/A.py");
    children[0]?.emit({ kind: "exit", code: 0, signal: null });
    expect(recordRun).toHaveBeenCalledOnce();
    clearOutput();
    expect(outputFilename()).toBe("run-output.txt");
    expect(spawnCommand()?.args).toContain("/proj/A.py");
    resetExampleOutput();
    setPoolStatus("cold");
  });

  it("records a live file under its starting project after opening examples", async () => {
    const { setBrood } = await import("../app/state");
    const { appendProjectRun } = await import("./runStore");
    setBrood("/lab");
    try {
      const run = spawnFile("/lab/A.py");
      await untilSpawned(1);
      children[0]?.resolve();
      await run;
      setBrood("/examples");
      children[0]?.emit({ kind: "exit", code: 0, signal: null });
      expect(recordRun).not.toHaveBeenCalled();
      expect(appendProjectRun).toHaveBeenCalledWith(
        "/lab",
        expect.objectContaining({ file: "A.py", outcome: "ok" }),
        expect.any(Number),
      );
    } finally {
      setBrood(null);
    }
  });

  it("starts one process when Run is pressed twice before the first has started", async () => {
    const first = spawnFile("/proj/a.py");
    const second = spawnFile("/proj/a.py");
    await untilSpawned(1);
    children[0]?.resolve();
    await Promise.all([first, second]);
    expect(children).toHaveLength(1);
    expect(spawnStatus()).toBe("running");
    children[0]?.emit({ kind: "exit", code: 0, signal: null });
    expect(spawnStatus()).toBe("idle");
  });

  it("kills the child when Stop is pressed while it is still starting", async () => {
    const run = spawnFile("/proj/a.py");
    await untilSpawned(1);
    expect(spawnStatus()).toBe("running");
    await stopSpawn();
    children[0]?.resolve();
    await run;
    expect(children[0]?.kills).toBe(1);
    expect(spawnStatus()).toBe("idle");
    expect(outcome()).toBe("stopped");
  });

  it("does not keep a dead handle when the exit arrives before the id", async () => {
    const run = spawnFile("/proj/a.py");
    await untilSpawned(1);
    children[0]?.emit({ kind: "exit", code: 0, signal: null });
    children[0]?.resolve();
    await run;
    expect(spawnStatus()).toBe("idle");
    // With no live handle, Stop has nothing to kill.
    await stopSpawn();
    expect(children[0]?.kills).toBe(0);
    // And the next run starts normally.
    const next = spawnFile("/proj/a.py");
    await untilSpawned(2);
    children[1]?.resolve();
    await next;
    expect(spawnStatus()).toBe("running");
    children[1]?.emit({ kind: "exit", code: 0, signal: null });
  });

  async function started(): Promise<FakeChild> {
    const before = children.length;
    const run = spawnFile("/proj/a.py");
    await untilSpawned(before + 1);
    const child = children[before];
    if (!child) throw new Error("no child was started");
    child.resolve();
    await run;
    return child;
  }
  const shown = () => {
    output.flush();
    return output.lines.map((l) => l.text);
  };

  it("asks for paced output and acknowledges each batch once it is drawn", async () => {
    const child = await started();
    expect(child.request.flowControl).toBe(true);
    child.emit({ kind: "stdout", text: "hello\n" });
    expect(child.acks).toBe(0);
    output.flush();
    expect(child.acks).toBe(1);
    child.emit({ kind: "exit", code: 0, signal: null });
  });

  it("says so when a program finishes without printing anything", async () => {
    const child = await started();
    child.emit({ kind: "exit", code: 0, signal: null });
    expect(shown()).toContain(
      "Your program ran without printing anything. Use print(...) to show a result.",
    );
  });

  it("does not say that about a program that printed", async () => {
    output.clear();
    const child = await started();
    child.emit({ kind: "stdout", text: "42\n" });
    child.emit({ kind: "exit", code: 0, signal: null });
    expect(shown().some((line) => line.includes("without printing"))).toBe(false);
  });

  it("ends a failed run in plain words", async () => {
    output.clear();
    const child = await started();
    child.emit({ kind: "stderr", text: "NameError: name 'x' is not defined\n" });
    child.emit({ kind: "exit", code: 1, signal: null });
    expect(outcome()).toBe("croak");
    const last = shown().pop() ?? "";
    expect(last).toMatch(/^Ended with an error after \d+\.\ds$/);
  });

  it("only mentions an exit code that says something", () => {
    expect(endedHow(1, null)).toBe("");
    expect(endedHow(3, null)).toBe(" (exit code 3)");
    expect(endedHow(null, 9)).toContain("memory");
    expect(endedHow(null, 15)).toBe(" (the system ended the program)");
  });

  it("starts Python so that charts are drawn into the results", async () => {
    const child = await started();
    expect(child.request.env?.MPLBACKEND).toBe("module://spawn_run_backend");
    expect(child.request.pythonPath).toBe("/cache/run");
    expect(JSON.parse(child.request.env?.SPAWN_PLOT_THEME ?? "{}")).toHaveProperty("background");
    child.emit({ kind: "exit", code: 0, signal: null });
  });

  it("puts a chart between the lines printed around it", async () => {
    output.clear();
    const child = await started();
    const chart = `\x1b]7770;sp-chart;${JSON.stringify({ kind: "figure", format: "png", data: "AAAA", width: 640, height: 480, title: "Squares" })}\x07`;
    const whole = `before\n${chart}after\n`;
    child.emit({ kind: "stdout", text: whole.slice(0, 30) });
    child.emit({ kind: "stdout", text: whole.slice(30) });
    child.emit({ kind: "exit", code: 0, signal: null });
    output.flush();
    const rows = output.lines.map((l) => (l.rich ? `<${l.rich.kind}>` : l.text));
    const at = rows.indexOf("<figure>");
    expect(rows[at - 1]).toBe("before");
    expect(rows[at + 1]).toBe("after");
    expect(rows.join("\n")).not.toContain("sp-chart");
  });

  it("says so when it had to use a different Python than the one selected", async () => {
    output.clear();
    pythonNote.value =
      "The selected Python (/gone/python) could not be found, so this run uses /venv/bin/python instead.";
    const child = await started();
    pythonNote.value = null;
    child.emit({ kind: "exit", code: 0, signal: null });
    expect(shown().some((line) => line.includes("could not be found"))).toBe(true);
  });

  describe("what a run records", () => {
    const recorded = () => vi.mocked(recordRun).mock.calls[0]?.[0];
    const savedVersionLine =
      "This run used the last saved version of a.py; your unsaved changes were not run.";

    it("keeps the saved file, not the unsaved editor text, when save-before-run is off", async () => {
      await updateSettings({ spawn: { saveBeforeSpawn: false } });
      output.clear();
      disk.text = "LR = 0.15\n";
      editor.text = "LR = 0.015\n";
      editor.dirty = true;
      const child = await started();
      child.emit({ kind: "exit", code: 0, signal: null });
      await updateSettings({ spawn: { saveBeforeSpawn: true } });
      expect(recorded()?.snapshot?.code).toBe("LR = 0.15\n");
      expect(recorded()?.ranSavedVersion).toBe(true);
      expect(shown()).toContain(savedVersionLine);
    });

    it("says nothing about a saved version when the editor has no unsaved changes", async () => {
      output.clear();
      editor.text = "print('hi')\n";
      const child = await started();
      child.emit({ kind: "exit", code: 0, signal: null });
      expect(recorded()?.snapshot?.code).toBe("print('hi')\n");
      expect(recorded()?.ranSavedVersion).toBeUndefined();
      expect(shown()).not.toContain(savedVersionLine);
    });

    it("records no code, rather than a guess, when the file cannot be read", async () => {
      disk.text = null;
      editor.text = "print('editor copy')\n";
      const child = await started();
      child.emit({ kind: "exit", code: 0, signal: null });
      expect(recorded()?.snapshot).toBeUndefined();
      expect(recorded()?.launch).toEqual({
        path: "/proj/a.py",
        python: "/venv/bin/python",
        cwd: "/proj",
        args: ["-u", "/proj/a.py"],
      });
    });

    it("records the interpreter, folder, start time, duration and outcome", async () => {
      const before = Date.now();
      const child = await started();
      child.emit({ kind: "exit", code: 1, signal: null });
      const run = recorded();
      expect(run?.launch?.python).toBe("/venv/bin/python");
      expect(run?.launch?.cwd).toBe("/proj");
      expect(run?.startedAt).toBeGreaterThanOrEqual(before);
      expect(run?.durationMs).toBeGreaterThanOrEqual(0);
      expect(run?.outcome).toBe("croak");
      expect(run?.exitCode).toBe(1);
    });
  });
});
