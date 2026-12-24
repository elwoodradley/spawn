import { describe, expect, it, vi } from "vitest";

import {
  MAX_KEPT_RUNS,
  recordRun,
  removeRun,
  restoreRuns,
  runs,
  type RunRecord,
} from "./runHistory";
import {
  appendProjectRun,
  loadRunHistory,
  saveRunHistory,
  clearHistoryMessage,
  clearRunHistory,
  MAX_STORED_PROJECTS,
  parseHistory,
  withProject,
} from "./runStore";

vi.mock(import("../ipc"), async (original) => {
  let storage: unknown = {};
  return {
    ...(await original()),
    getRunHistory: () => Promise.resolve(storage),
    setRunHistory: (value: unknown) => {
      storage = value;
      return Promise.resolve();
    },
  };
});

const rec = (id: number): RunRecord => ({
  id,
  startedAt: id,
  file: "train.py",
  command: "python -u train.py",
  durationMs: 10,
  outcome: "ok",
  series: [{ name: "loss", points: [{ step: 1, value: 0.5 }] }],
  finals: { loss: 0.5 },
  snapshot: { path: "/p/train.py", code: "x = 1", python: "py", cwd: "/p", args: ["-u"] },
});

it("queues a late run behind project saves and reads it back without changing another project", async () => {
  void saveRunHistory("/lab", [rec(1), rec(2)]);
  void saveRunHistory("/examples", [rec(9)]);
  void appendProjectRun("/lab", rec(3), 2);
  expect((await loadRunHistory("/lab")).map((r) => r.id)).toEqual([2, 3]);
  expect((await loadRunHistory("/examples")).map((r) => r.id)).toEqual([9]);
});

it("keeps a cold-start completion distinct after switching projects and restoring history", async () => {
  const original = { ...rec(1), file: "original.py" };
  const other = { ...rec(7), file: "other.py" };
  await saveRunHistory("/a", [original]);
  await saveRunHistory("/b", [other]);
  // A had not loaded its saved IDs when the run was numbered. B is now visible.
  restoreRuns(await loadRunHistory("/b"));
  try {
    await appendProjectRun("/a", { ...rec(1), file: "late.py" }, 5);
    expect(runs()).toEqual([other]);
    expect(await loadRunHistory("/b")).toEqual([other]);

    restoreRuns(await loadRunHistory("/a"));
    expect.soft(runs().map((r) => [r.id, r.file])).toEqual([
      [1, "original.py"],
      [2, "late.py"],
    ]);
    removeRun(1);
    expect(runs().map((r) => r.file)).toEqual(["late.py"]);
    await saveRunHistory("/a", runs());
    expect((await loadRunHistory("/a")).map((r) => r.id)).toEqual([2]);
  } finally {
    restoreRuns([]);
  }
});

it("allocates against the latest stored IDs before applying retention", async () => {
  await saveRunHistory("/limited", [rec(4), rec(5)]);
  void appendProjectRun("/limited", rec(4), 2);
  await appendProjectRun("/limited", rec(5), 2);
  expect((await loadRunHistory("/limited")).map((r) => r.id)).toEqual([6, 7]);
  await appendProjectRun("/limited", rec(1), 0);
  expect(await loadRunHistory("/limited")).toEqual([]);
});

describe("parseHistory", () => {
  it("reserves later IDs and repairs independent groups once, in original order", () => {
    const list = [7, 7, 8, 2, 7, 2, 19, 1].map((id, i) => ({ ...rec(id), startedAt: i }));
    const other = [rec(7), rec(2), rec(19)];
    const input = {
      A: { savedAt: 1, runs: [{ ...rec(7), series: null }, ...list] },
      B: { savedAt: 2, runs: other },
    };
    const out = parseHistory(input);
    const repaired = out.A!.runs;
    expect(new Set(repaired.map((r) => r.id)).size).toBe(list.length);
    for (const i of [0, 2, 3, 6, 7]) expect(repaired[i]).toEqual(list[i]);
    expect(repaired.map((r, i) => ({ ...r, id: list[i]!.id }))).toEqual(list);
    expect(out.B).toEqual(input.B);
    expect(parseHistory(input)).toEqual(out);
    expect(parseHistory(JSON.parse(JSON.stringify(out)))).toEqual(out);
  });

  it("keeps repaired, late and new IDs safe when the counter reaches its limit", async () => {
    const max = Number.MAX_SAFE_INTEGER;
    await saveRunHistory("/edge", [rec(max), rec(max), rec(1), rec(max + 1)]);
    await appendProjectRun("/edge", { ...rec(max), file: "late.py" }, 5);
    const saved = await loadRunHistory("/edge");
    expect(saved).toHaveLength(4);
    expect(saved[0]).toEqual(rec(max));
    expect(saved[2]).toEqual(rec(1));
    expect(saved[3]?.file).toBe("late.py");
    restoreRuns(saved);
    try {
      recordRun(rec(1), 5);
      const ids = runs().map((r) => r.id);
      expect(ids.every(Number.isSafeInteger)).toBe(true);
      expect(new Set(ids).size).toBe(5);
      await saveRunHistory("/edge", runs());
      expect(await loadRunHistory("/edge")).toEqual(runs());
      await appendProjectRun("/edge", rec(max), 2);
      expect((await loadRunHistory("/edge")).map((r) => r.startedAt)).toEqual([1, max]);
      await appendProjectRun("/edge", rec(max), 0);
      expect(await loadRunHistory("/edge")).toEqual([]);
    } finally {
      restoreRuns([]);
    }
  });

  it("keeps valid projects and runs, drops the rest", () => {
    const out = parseHistory({
      "/a": { savedAt: 1, runs: [rec(1), { id: "bad" }, rec(2)] },
      "/b": "junk",
      "/c": { runs: [] },
    });
    expect(Object.keys(out)).toEqual(["/a"]);
    expect(out["/a"]?.runs.map((r) => r.id)).toEqual([1, 2]);
    expect(out["/a"]?.runs[0]?.snapshot?.code).toBe("x = 1");
  });

  it("accepts records without the optional fields", () => {
    const { snapshot: _s, finals: _f, ...old } = rec(1);
    expect(parseHistory({ "/a": { savedAt: 1, runs: [old] } })["/a"]?.runs).toHaveLength(1);
  });

  it("returns an empty map for anything else", () => {
    expect(parseHistory(null)).toEqual({});
    expect(parseHistory(3)).toEqual({});
  });
});

describe("withProject", () => {
  it("stores as many runs as the setting allows and stamps the save time", () => {
    const list = Array.from({ length: MAX_KEPT_RUNS }, (_, i) => rec(i + 1));
    const out = withProject({}, "/a", list, 42);
    expect(out["/a"]?.savedAt).toBe(42);
    expect(out["/a"]?.runs).toHaveLength(MAX_KEPT_RUNS);
  });

  it("never stores more than the setting's upper limit", () => {
    const list = Array.from({ length: MAX_KEPT_RUNS + 3 }, (_, i) => rec(i + 1));
    const out = withProject({}, "/a", list, 42);
    expect(out["/a"]?.runs).toHaveLength(MAX_KEPT_RUNS);
    expect(out["/a"]?.runs[0]?.id).toBe(4);
  });

  it("stores the launch details and the saved-version flag", () => {
    const run: RunRecord = {
      ...rec(1),
      snapshot: undefined,
      launch: { path: "/p/train.py", python: "py", cwd: "/p", args: ["-u"] },
      ranSavedVersion: true,
      exitCode: 1,
    };
    const stored = parseHistory(JSON.parse(JSON.stringify(withProject({}, "/a", [run], 1))));
    expect(stored["/a"]?.runs[0]?.launch?.python).toBe("py");
    expect(stored["/a"]?.runs[0]?.ranSavedVersion).toBe(true);
    expect(stored["/a"]?.runs[0]?.exitCode).toBe(1);
  });

  it("prunes the least recently saved projects", () => {
    let history = {};
    for (let i = 0; i < MAX_STORED_PROJECTS + 2; i++) {
      history = withProject(history, `/p${i}`, [rec(1)], i);
    }
    const roots = Object.keys(history);
    expect(roots).toHaveLength(MAX_STORED_PROJECTS);
    expect(roots).not.toContain("/p0");
    expect(roots).not.toContain("/p1");
    expect(roots).toContain(`/p${MAX_STORED_PROJECTS + 1}`);
  });
});

describe("clearRunHistory", () => {
  it("names what will be removed before removing it", async () => {
    restoreRuns([rec(1), rec(2), rec(3)]);
    const ask = vi.fn(() => Promise.resolve(true));
    expect(await clearRunHistory(ask)).toBe(true);
    expect(ask).toHaveBeenCalledWith(clearHistoryMessage(3), { yes: "Clear history", no: "Keep" });
    expect(clearHistoryMessage(3)).toContain("all 3 kept runs");
    expect(clearHistoryMessage(3)).toContain("Your files are not changed");
    expect(clearHistoryMessage(1)).toContain("the 1 kept run:");
    expect(runs()).toHaveLength(0);
  });

  it("keeps every run when the answer is no", async () => {
    restoreRuns([rec(1), rec(2)]);
    expect(await clearRunHistory(() => Promise.resolve(false))).toBe(false);
    expect(runs()).toHaveLength(2);
  });

  it("does not ask when there is nothing to clear", async () => {
    restoreRuns([]);
    const ask = vi.fn(() => Promise.resolve(true));
    expect(await clearRunHistory(ask)).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });
});
