import { expect, it, vi } from "vitest";
import { setBrood } from "../app/state";
import { getRunHistory, setRunHistory } from "../ipc";
import { recordRun, removeRun, runs, type RunRecord } from "./runHistory";
import { installRunHistory, loadRunHistory, withProject } from "./runStore";

vi.mock("../ipc", () => ({ getRunHistory: vi.fn(), setRunHistory: vi.fn() }));
vi.mock("../app/state", async () => {
  const { createSignal } = await import("solid-js");
  const [brood, setBrood] = createSignal<string | null>(null);
  return { brood, setBrood };
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

it.each([0, 1])("forgets only legacy record %i across a restart", async (index) => {
  const original = ["first.py", "second.py", "third.py"].map((file, i): RunRecord => ({
    id: i === 2 ? 9 : 7,
    file,
    startedAt: i,
    command: "python " + file,
    durationMs: 10,
    outcome: "ok",
    series: [{ name: "loss", points: [{ step: 1, value: i }] }],
    snapshot: { path: "A/" + file, code: "print(" + i + ")", python: "python", cwd: "A", args: [] },
  }));
  let disk = JSON.stringify(withProject({}, "A", original));
  vi.mocked(getRunHistory).mockImplementation(() => Promise.resolve(JSON.parse(disk) as unknown));
  vi.mocked(setRunHistory).mockImplementation((value) => {
    disk = JSON.stringify(value);
    return Promise.resolve();
  });
  setBrood("A");
  let dispose = installRunHistory();
  try {
    await vi.waitFor(() => expect(runs()).toHaveLength(3));
    expect(setRunHistory).not.toHaveBeenCalled();
    const restored = runs();
    expect(restored).toEqual([original[0], { ...original[1], id: restored[1]!.id }, original[2]]);
    removeRun(restored[index]!.id);
    const remaining = restored.filter((_, i) => i !== index);
    expect(await loadRunHistory("A")).toEqual(remaining);
    dispose();
    dispose = installRunHistory();
    await vi.waitFor(() => expect(runs()).toEqual(remaining));
    recordRun({ ...original[0]!, file: "new.py" }, 5);
    const saved = await loadRunHistory("A");
    expect(saved.slice(0, 2)).toEqual(remaining);
    expect(new Set(saved.map((r) => r.id)).size).toBe(3);
  } finally {
    dispose();
    setBrood(null);
    vi.resetAllMocks();
  }
});

it.each([false, true])(
  "preserves a run that finishes during a delayed A → B → A restore (leave again = %s)",
  async (leaveAgain) => {
    const rec = (id: number, file: string): RunRecord => ({
      id,
      file,
      startedAt: id,
      command: "python",
      durationMs: 10,
      outcome: "ok",
      series: [],
    });
    let disk = withProject(withProject({}, "A", [rec(1, "old.py")]), "B", [rec(2, "other.py")]);
    const read = vi.mocked(getRunHistory).mockImplementation(() => Promise.resolve(disk));
    const writes: (typeof disk)[] = [];
    vi.mocked(setRunHistory).mockImplementation((value) => {
      disk = value as typeof disk;
      writes.push(disk);
      return Promise.resolve();
    });
    const files = () => runs().map((r) => r.file);
    setBrood("A");
    const dispose = installRunHistory();
    try {
      await vi.waitFor(() => expect(files()).toEqual(["old.py"]));
      await loadRunHistory("A");
      setBrood("B");
      await vi.waitFor(() => expect(files()).toEqual(["other.py"]));
      await loadRunHistory("B");
      const snapshot = disk;
      const started = deferred<void>();
      const delayed = deferred<unknown>();
      read.mockImplementationOnce(() => {
        started.resolve();
        return delayed.promise;
      });
      setBrood("A");
      await started.promise;
      writes.length = 0;
      // The controller sees the original project again, so it records locally.
      recordRun(rec(3, "completed.py"), 5);
      if (leaveAgain) {
        setBrood("B");
        await vi.waitFor(() => expect(files()).toEqual(["other.py"]));
        setBrood("A");
        await vi.waitFor(() => expect(files()).toEqual(["old.py", "completed.py"]));
      }
      delayed.resolve(snapshot);
      await new Promise((resolve) => setTimeout(resolve, 0));
      const stored = await loadRunHistory("A");
      expect(files()).toEqual(["old.py", "completed.py"]);
      expect(new Set(stored.map((r) => r.id)).size).toBe(2);
      expect(stored.map((r) => r.file)).toEqual(["old.py", "completed.py"]);
      expect(writes.flatMap((h) => h.A?.runs.map((r) => r.file))).not.toContain("other.py");
      expect((await loadRunHistory("B")).map((r) => r.file)).toEqual(["other.py"]);
    } finally {
      dispose();
      setBrood(null);
      vi.resetAllMocks();
    }
  },
);
