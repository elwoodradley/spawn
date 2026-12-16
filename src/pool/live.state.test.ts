import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import type { ProcEvent } from "../ipc";

interface FakeKernel {
  onMessage: (line: string) => void;
}

const kernels: FakeKernel[] = [];

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("../ipc", () => ({
  poolStart: (
    _request: unknown,
    _onProc: (event: ProcEvent) => void,
    onMessage: (line: string) => void,
  ): Promise<number> => {
    kernels.push({ onMessage });
    return Promise.resolve(kernels.length);
  },
  poolSend: vi.fn(() => Promise.resolve()),
  poolInterrupt: vi.fn(() => Promise.resolve()),
}));
vi.mock("../app/state", () => {
  const [brood] = createSignal("/proj");
  return { brood };
});
vi.mock("../env/store", () => {
  const [python] = createSignal("/venv/bin/python");
  return { selectedInterpreter: python };
});
const system = vi.hoisted(() => ({ lines: [] as string[] }));
vi.mock("../spawn/controller", () => ({
  output: { append: vi.fn(), system: (text: string) => system.lines.push(text) },
  setStdinFallback: vi.fn(),
}));
vi.mock("../theme/store", () => {
  const [theme] = createSignal({ plot: {} });
  return { currentTheme: theme };
});

const { installLivePool } = await import("./live");
const { pool } = await import("./client");
const { onExecFinished } = await import("./hooks");
const { poolSend } = await import("../ipc");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const newest = () => kernels[kernels.length - 1];
const ready = () => newest()?.onMessage(JSON.stringify({ event: "ready", python: "3.12.1" }));
/** The last request of one kind the console was sent. */
const asked = (op: string) =>
  vi
    .mocked(poolSend)
    .mock.calls.map(([, line]) => JSON.parse(line) as { id?: number; op: string })
    .filter((m) => m.op === op)
    .pop();
const answer = (op: string, data: unknown) =>
  newest()?.onMessage(JSON.stringify({ event: "result", id: asked(op)?.id, data }));

describe("Interactive Console state", () => {
  installLivePool();

  it("has nothing to clear or describe while it is not running", async () => {
    expect(await pool().clearVariables()).toBe(false);
    expect(await pool().state()).toBeNull();
    expect(asked("clear_variables")).toBeUndefined();
  });

  it("says once that a console that just started has no variables", async () => {
    const cell = { code: "1", file: null, startLine: 1, scope: "cell" as const, cwd: null };
    void pool().exec(cell);
    await tick();
    ready();
    await tick();
    expect(system.lines.filter((l) => l === "Console started. It has no variables yet.")).toEqual([
      "Console started. It has no variables yet.",
    ]);
  });

  it("says a restarted console has no variables, in the restart's own words", async () => {
    system.lines.length = 0;
    const restarted = pool().restart();
    await tick();
    ready();
    await restarted;
    expect(system.lines).toContain("Console restarted. It has no variables.");
    expect(system.lines).not.toContain("Console started. It has no variables yet.");
  });

  it("describes itself with the console's own answer", async () => {
    const wanted = pool().state();
    await tick();
    const info = {
      started: 1_767_621_720.5,
      execCount: 3,
      python: "3.12.1",
      executable: "/venv/bin/python",
      cwd: "/proj",
    };
    answer("state", info);
    expect(await wanted).toEqual(info);
    const empty = pool().state();
    await tick();
    answer("state", null);
    expect(await empty).toBeNull();
  });

  it("clears variables and tells the listeners what the console holds now", async () => {
    const heard: Array<{ file: string | null; count: number }> = [];
    const stop = onExecFinished(({ request, variables }) =>
      heard.push({ file: request.file, count: variables.length }),
    );
    const cleared = pool().clearVariables();
    await tick();
    answer("clear_variables", { cleared: 7 });
    await tick();
    answer("variables", []);
    expect(await cleared).toBe(true);
    expect(heard).toEqual([{ file: null, count: 0 }]);
    stop();
  });

  it("reports a clear the console did not answer", async () => {
    const cleared = pool().clearVariables();
    await tick();
    answer("clear_variables", null);
    expect(await cleared).toBe(false);
  });
});
