import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ExecRequest, ExecResult } from "./protocol";

const log: string[] = [];
const waiting: Array<(result: ExecResult) => void> = [];

vi.mock("../app/layout", () => ({ setOutputVisible: vi.fn() }));
vi.mock("../app/project", () => ({ resolveWorkingDirectory: () => "/proj" }));
vi.mock("../app/settings", () => ({ settings: () => ({ spawn: { saveBeforeSpawn: false } }) }));
vi.mock("../app/state", () => ({ activeFilePath: () => "/proj/train.py" }));
vi.mock("../app/toast", () => ({ toast: (message: string) => log.push(`toast: ${message}`) }));
vi.mock("../editor/documents", () => ({ saveAllDirty: vi.fn() }));
vi.mock("../ipc", () => ({ baseName: (path: string) => path.split("/").pop() }));
vi.mock("../output/OutputPanel", () => ({ showOutputTab: vi.fn() }));
vi.mock("../spawn/controller", () => {
  let block = 0;
  return {
    beginConsoleOutput: vi.fn(),
    output: {
      beginBlock: (label: string) => {
        log.push(`label: ${label}`);
        return ++block;
      },
    },
  };
});
vi.mock("./client", () => ({
  pool: () => ({
    exec: (request: ExecRequest) => {
      log.push(`exec: ${request.code}`);
      return new Promise<ExecResult>((resolve) => waiting.push(resolve));
    },
  }),
}));
vi.mock("./variables", () => ({ refreshVariables: () => Promise.resolve() }));

const { consoleLostItsVariables, runPiece } = await import("./runPiece");
const { execLog, resetTracker } = await import("./execTracker");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const piece = (code: string, startLine: number) => ({
  code,
  startLine,
  endLine: startLine + 1,
  scope: "cell" as const,
  from: startLine * 10,
  to: startLine * 10 + 5,
});
const finish = (ok: boolean) => waiting.shift()?.({ exec: 1, ok, durationMs: 1 });

describe("sending pieces to the console", () => {
  beforeEach(() => {
    log.length = 0;
    waiting.length = 0;
    resetTracker();
  });

  it("labels a cell, runs it and records how it ended", async () => {
    const done = runPiece(piece("x = 1", 2));
    expect(execLog().records.map((r) => r.status)).toEqual(["running"]);
    await tick();
    expect((await import("../spawn/controller")).beginConsoleOutput).toHaveBeenCalledWith(
      "/proj/train.py",
    );
    expect(log).toEqual([
      "label: Cell · lines 2 to 3 · the console remembers variables",
      "exec: x = 1",
    ]);
    finish(true);
    expect(await done).toBe(true);
    const record = execLog().records[0];
    expect(record).toMatchObject({ status: "ok", file: "/proj/train.py", text: "x = 1" });
    expect(record?.block).not.toBeNull();
  });

  it("writes the second cell's label only when the first has finished", async () => {
    const first = runPiece(piece("a = 1", 2));
    const second = runPiece(piece("b = 2", 5));
    await tick();
    expect(log.filter((l) => l.startsWith("label"))).toHaveLength(1);
    expect(execLog().records.map((r) => r.status)).toEqual(["running", "running"]);
    finish(false);
    expect(await first).toBe(false);
    await tick();
    expect(log).toEqual([
      "label: Cell · lines 2 to 3 · the console remembers variables",
      "exec: a = 1",
      "label: Cell · lines 5 to 6 · the console remembers variables",
      "exec: b = 2",
    ]);
    finish(true);
    expect(await second).toBe(true);
    expect(execLog().records.map((r) => r.status)).toEqual(["failed", "ok"]);
  });

  it("drops a cell that was still waiting when the console stopped", async () => {
    const first = runPiece(piece("a = 1", 2));
    const second = runPiece(piece("b = 2", 5));
    await tick();
    consoleLostItsVariables();
    finish(false);
    expect(await first).toBe(false);
    expect(await second).toBe(false);
    expect(log.filter((l) => l.startsWith("exec"))).toEqual(["exec: a = 1"]);
  });

  it("keeps the queue after a clear, which is not a restart", async () => {
    const first = runPiece(piece("a = 1", 2));
    const second = runPiece(piece("b = 2", 5));
    await tick();
    consoleLostItsVariables(false);
    finish(true);
    await first;
    await tick();
    finish(true);
    expect(await second).toBe(true);
  });

  it("does not send an empty cell", async () => {
    expect(await runPiece(piece("  \n", 2))).toBe(false);
    expect(log).toEqual(["toast: Nothing to run: the cell is empty"]);
    expect(execLog().records).toEqual([]);
  });
});
