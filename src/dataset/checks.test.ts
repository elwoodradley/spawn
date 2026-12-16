import { createSignal } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ExecFinished } from "../pool/hooks";
import type { PoolStatus, VariableInfo } from "../pool/protocol";

const [poolStatus, setPoolStatus] = createSignal<PoolStatus>("idle");
const [brood, setBrood] = createSignal<string | null>("/hw1");
const datasetHealth = vi.fn<(name: string) => Promise<unknown>>();
const appendRich = vi.fn();
const system = vi.fn();
const listeners = new Set<(info: ExecFinished) => void>();

vi.mock("../app/settings", () => ({ settings: () => ({ console: { datasetChecks: true } }) }));
vi.mock("../app/state", () => ({ brood }));
vi.mock("../pool/client", () => ({ pool: () => ({ datasetHealth }), poolStatus }));
vi.mock("../pool/hooks", () => ({
  onExecFinished: (listener: (info: ExecFinished) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
}));
vi.mock("../spawn/controller", () => ({ output: { appendRich, system } }));

const { installDatasetChecks } = await import("./checks");
const { datasetTracker } = await import("./tracker");

const frame = (name: string): VariableInfo => ({
  name,
  type: "DataFrame",
  summary: "DataFrame 400×5",
  shape: [400, 5],
  dtype: null,
  size: null,
});

let exec = 0;
async function finish(variables: VariableInfo[]): Promise<void> {
  exec++;
  for (const listener of listeners) {
    listener({
      request: {
        code: "df = load()",
        file: "/hw1/train.py",
        startLine: 12,
        scope: "cell",
        cwd: null,
      },
      result: { exec, ok: true, durationMs: 1 },
      variables,
    });
  }
  // Let the queued report run.
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("installDatasetChecks", () => {
  beforeEach(() => {
    datasetTracker.reset();
    datasetHealth.mockReset();
    datasetHealth.mockResolvedValue({ rows: 400 });
    appendRich.mockClear();
    system.mockClear();
    setPoolStatus("idle");
  });

  it("reports a new dataset once", async () => {
    const uninstall = installDatasetChecks();
    await finish([frame("df")]);
    await finish([frame("df")]);
    expect(datasetHealth).toHaveBeenCalledTimes(1);
    // The report carries which run it describes: when, and the cell that ran.
    expect(appendRich).toHaveBeenCalledWith(
      {
        kind: "dataset",
        name: "df",
        health: { rows: 400 },
        checked: {
          at: expect.any(Number) as number,
          file: "/hw1/train.py",
          line: 12,
          scope: "cell",
        },
      },
      exec - 1,
    );
    // A cell that leaves the shape alone brings no second report by itself.
    expect(datasetHealth).toHaveBeenCalledWith("df");
    uninstall();
    expect(listeners.size).toBe(0);
  });

  it("checks a re-created variable again after the console stopped", async () => {
    const uninstall = installDatasetChecks();
    await finish([frame("df")]);
    setPoolStatus("cold");
    setPoolStatus("idle");
    await finish([frame("df")]);
    expect(datasetHealth).toHaveBeenCalledTimes(2);
    setPoolStatus("croaked");
    setPoolStatus("idle");
    await finish([frame("df")]);
    expect(datasetHealth).toHaveBeenCalledTimes(3);
    // Busy and back is the same console: nothing is forgotten.
    setPoolStatus("busy");
    setPoolStatus("idle");
    await finish([frame("df")]);
    expect(datasetHealth).toHaveBeenCalledTimes(3);
    uninstall();
  });

  it("forgets a dismissal when the console stops or another project opens", () => {
    const uninstall = installDatasetChecks();
    datasetTracker.dismiss("df");
    setPoolStatus("cold");
    expect(datasetTracker.isDismissed("df")).toBe(false);
    datasetTracker.dismiss("df");
    setBrood("/hw2");
    expect(datasetTracker.isDismissed("df")).toBe(false);
    uninstall();
    // After uninstall nothing is watching any more.
    datasetTracker.dismiss("df");
    setBrood("/hw3");
    expect(datasetTracker.isDismissed("df")).toBe(true);
  });

  it("says in one plain line when a check could not run, and carries on with the next", async () => {
    datasetHealth.mockRejectedValueOnce(new Error("pool gone"));
    const uninstall = installDatasetChecks();
    await finish([frame("df"), frame("other")]);
    expect(system).toHaveBeenCalledTimes(1);
    expect(system).toHaveBeenCalledWith("Dataset check for df could not run.");
    expect(appendRich).toHaveBeenCalledTimes(1);
    expect(appendRich.mock.calls[0]?.[0]).toMatchObject({ name: "other" });
    uninstall();
  });
});
