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

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("../ipc", () => ({
  baseName: (p: string) => p.split(/[\\/]/).pop() ?? p,
  notify: vi.fn(() => Promise.resolve()),
  readText: vi.fn(() => Promise.resolve("print('hi')\n")),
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
  documentText: () => null,
  saveAllDirty: () => new Promise((resolve) => setTimeout(resolve, 5)),
}));
const pythonNote: { value: string | null } = { value: null };
vi.mock("../env/store", () => ({
  runnableInterpreter: () => Promise.resolve({ path: "/venv/bin/python", note: pythonNote.value }),
}));
vi.mock("../app/project", () => ({ resolveWorkingDirectory: () => "/proj" }));
vi.mock("./runHistory", () => ({ recordRun: vi.fn() }));
vi.mock("../theme/store", () => ({
  currentTheme: () => ({
    plot: { background: "#000", foreground: "#fff", grid: "#333", series: [] },
  }),
}));

const { endedHow, outcome, output, spawnFile, spawnStatus, stopSpawn } =
  await import("./controller");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function untilSpawned(count: number): Promise<void> {
  for (let i = 0; i < 50 && children.length < count; i++) await tick();
}

beforeEach(() => {
  children.length = 0;
});

describe("run controller", () => {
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
});
