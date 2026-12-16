import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import type { ProcEvent } from "../ipc";

interface FakeKernel {
  id: number;
  onProc: (event: ProcEvent) => void;
  onMessage: (line: string) => void;
}

const kernels: FakeKernel[] = [];
/** When set, poolStart waits for this before returning the id. */
let gate: Promise<void> | null = null;

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("../ipc", () => ({
  poolStart: async (
    _request: unknown,
    onProc: (event: ProcEvent) => void,
    onMessage: (line: string) => void,
  ): Promise<number> => {
    const kernel = { id: kernels.length + 1, onProc, onMessage };
    kernels.push(kernel);
    if (gate) await gate;
    return kernel.id;
  },
  poolSend: vi.fn(() => Promise.resolve()),
  poolInterrupt: vi.fn(() => Promise.resolve()),
}));
const project = vi.hoisted(() => ({ set: (_root: string) => {} }));
vi.mock("../app/state", () => {
  const [brood, setBrood] = createSignal("/proj");
  project.set = setBrood;
  return { brood };
});
vi.mock("../env/store", () => {
  const [python] = createSignal("/venv/bin/python");
  return { selectedInterpreter: python };
});
vi.mock("../spawn/controller", () => ({
  output: { append: vi.fn(), system: vi.fn() },
  setStdinFallback: vi.fn(),
}));
vi.mock("../theme/store", () => {
  const [theme] = createSignal({ plot: {} });
  return { currentTheme: theme };
});

const { installLivePool, poolProcId } = await import("./live");
const { pool, poolStatus } = await import("./client");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const ready = (k: FakeKernel | undefined) =>
  k?.onMessage(JSON.stringify({ event: "ready", python: "3.12.1" }));

describe("Interactive Console lifecycle", () => {
  installLivePool();

  it("is not torn down by the previous kernel exiting after the restart began", async () => {
    const first = pool().restart();
    await tick();
    ready(kernels[0]);
    await first;
    expect(poolProcId()).toBe(1);

    const second = pool().restart();
    await tick();
    // The old kernel's exit and closed notice arrive while the new one starts.
    kernels[0]?.onProc({ kind: "exit", code: 0, signal: null });
    kernels[0]?.onMessage(JSON.stringify({ event: "closed" }));
    ready(kernels[1]);
    await second;

    expect(kernels).toHaveLength(2);
    expect(poolProcId()).toBe(2);
    expect(poolStatus()).toBe("idle");
  });

  it("does not wait forever when the kernel dies before its id arrives", async () => {
    await pool().shutdown();
    let open = () => {};
    gate = new Promise<void>((resolve) => (open = resolve));
    const run = pool().exec({ code: "1", file: null, startLine: 1, scope: "cell", cwd: null });
    await tick();
    kernels[kernels.length - 1]?.onProc({ kind: "exit", code: 1, signal: null });
    open();
    gate = null;
    const result = await run;
    expect(result.ok).toBe(false);
    expect(poolProcId()).toBeNull();
    expect(poolStatus()).toBe("croaked");
  });

  it("stays busy until the last queued cell is done", async () => {
    const { poolSend } = await import("../ipc");
    const sent = () =>
      vi
        .mocked(poolSend)
        .mock.calls.map(([, line]) => JSON.parse(line) as { id?: number; op: string })
        .filter((m) => m.op === "exec");
    const cell = { code: "1", file: null, startLine: 1, scope: "cell" as const, cwd: null };
    const first = pool().exec(cell);
    await tick();
    const kernel = kernels[kernels.length - 1];
    ready(kernel);
    await tick();
    const second = pool().exec(cell);
    await tick();
    const [a, b] = sent().slice(-2);
    kernel?.onMessage(JSON.stringify({ event: "done", id: a?.id, ok: true }));
    await first;
    expect(poolStatus()).toBe("busy");
    kernel?.onMessage(JSON.stringify({ event: "done", id: b?.id, ok: true }));
    await second;
    expect(poolStatus()).toBe("idle");
  });

  it("answers a page request with the console's page, labels included, and passes the sort on", async () => {
    const { poolSend } = await import("../ipc");
    const cell = { code: "1", file: null, startLine: 1, scope: "cell" as const, cwd: null };
    void pool().exec(cell);
    await tick();
    const kernel = kernels[kernels.length - 1];
    ready(kernel);
    await tick();
    const asked = () =>
      vi
        .mocked(poolSend)
        .mock.calls.map(([, line]) => JSON.parse(line) as Record<string, unknown>)
        .filter((m) => m.op === "table_rows")
        .pop();
    const wanted = pool().tableRows("t1-1", 200, 100, { column: 2, descending: true });
    await tick();
    expect(asked()).toMatchObject({
      ref: "t1-1",
      rowStart: 200,
      count: 100,
      sortBy: 2,
      descending: true,
    });
    const page = {
      status: "ok",
      message: null,
      rows: [[9999]],
      index: ["id-0319"],
      rowStart: 200,
      total: 500,
      sorted: true,
      notes: [],
    };
    kernel?.onMessage(JSON.stringify({ event: "result", id: asked()?.id, data: page }));
    expect(await wanted).toEqual(page);

    // An unsorted request sends no sort at all.
    const plain = pool().tableRows("t1-1", 0, 100);
    await tick();
    expect(asked()).not.toHaveProperty("sortBy");
    // The console answering with nothing is a failure, never an empty last page.
    kernel?.onMessage(JSON.stringify({ event: "result", id: asked()?.id, data: null }));
    expect(await plain).toMatchObject({ status: "failed", rows: [], index: [] });
  });

  it("says the console is not running instead of returning an empty page", async () => {
    await pool().shutdown();
    const page = await pool().tableRows("t1-1", 200, 100);
    expect(page.status).toBe("stopped");
    expect(page.message).toContain("from an earlier run");
    expect(await pool().viewAs("a1-2", "images")).toMatchObject({ status: "stopped" });
    expect(await pool().datasetHealth("df", "label")).toBeNull();
  });

  it("stops the console and forgets its variables when another project opens", async () => {
    const { refreshVariables, variables } = await import("./variables");
    const { poolSend } = await import("../ipc");
    const cell = { code: "1", file: null, startLine: 1, scope: "cell" as const, cwd: null };
    void pool().exec(cell);
    await tick();
    ready(kernels[kernels.length - 1]);
    await tick();
    expect(poolProcId()).not.toBeNull();
    const refreshed = refreshVariables();
    await tick();
    const asked = vi
      .mocked(poolSend)
      .mock.calls.map(([, line]) => JSON.parse(line) as { id?: number; op: string })
      .filter((m) => m.op === "variables")
      .pop();
    const df = {
      name: "df",
      type: "DataFrame",
      summary: "3 rows",
      shape: null,
      dtype: null,
      size: null,
    };
    kernels[kernels.length - 1]?.onMessage(
      JSON.stringify({ event: "result", id: asked?.id, data: [df] }),
    );
    await refreshed;
    expect(variables.list).toHaveLength(1);
    project.set("/other");
    await tick();
    expect(poolProcId()).toBeNull();
    expect(variables.list).toHaveLength(0);
  });
});
