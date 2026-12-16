import { beforeEach, describe, expect, it, vi } from "vitest";

const world = { saveBeforeSpawn: true, dirty: new Set<string>() };
const saveAllDirty = vi.fn(() => Promise.resolve());
const runChecks = vi.fn(() => Promise.resolve());

vi.mock("../ipc", () => ({
  dirName: (p: string) => p.slice(0, p.lastIndexOf("/")),
  joinPath: (...parts: string[]) => parts.join("/"),
  listDir: vi.fn(),
  pathExists: vi.fn(),
  readText: vi.fn(),
}));
vi.mock("../app/project", () => ({
  describeWorkingDirectory: (p: string) => p,
  projectSettings: () => ({}),
  resolveWorkingDirectory: () => "/proj",
}));
vi.mock("../app/settings", () => ({
  settings: () => ({
    spawn: { saveBeforeSpawn: world.saveBeforeSpawn },
    check: { timeoutSeconds: 120 },
  }),
}));
vi.mock("../app/state", () => ({ brood: () => "/proj" }));
vi.mock("../editor/documents", () => ({ saveAllDirty, dirtyPaths: () => world.dirty }));
vi.mock("../env/store", () => ({
  interpreterInfo: () => null,
  selectedCandidate: () => null,
  selectedInterpreter: () => "/venv/bin/python",
}));
vi.mock("./process", () => ({ runToCompletion: vi.fn() }));
vi.mock("./sequence", () => ({ runChecks }));

const { checkedContext, checkedSavedOnly, runCheck } = await import("./runner");

describe("runCheck and the save-before-running setting", () => {
  beforeEach(() => {
    saveAllDirty.mockClear();
    runChecks.mockClear();
    world.saveBeforeSpawn = true;
    world.dirty = new Set();
  });

  it("saves first when the setting is on, like Run does", async () => {
    world.dirty = new Set(["/proj/a.py"]);
    await runCheck("/proj/a.py");
    expect(saveAllDirty).toHaveBeenCalledTimes(1);
    expect(checkedSavedOnly()).toBe(false);
    expect(runChecks).toHaveBeenCalledTimes(1);
  });

  it("does not save with the setting off, and says the saved version was checked", async () => {
    world.saveBeforeSpawn = false;
    world.dirty = new Set(["/proj/a.py"]);
    await runCheck("/proj/a.py");
    expect(saveAllDirty).not.toHaveBeenCalled();
    expect(checkedSavedOnly()).toBe(true);
    expect(runChecks).toHaveBeenCalledTimes(1);
  });

  it("says nothing with the setting off when there is nothing unsaved", async () => {
    world.saveBeforeSpawn = false;
    await runCheck("/proj/a.py");
    expect(checkedSavedOnly()).toBe(false);
    world.dirty = new Set(["/proj/a.py"]);
    await runCheck("/proj/a.py");
    expect(checkedSavedOnly()).toBe(true);
    world.saveBeforeSpawn = true;
    await runCheck("/proj/a.py");
    expect(checkedSavedOnly()).toBe(false);
  });

  it("records the Python, folder and saved-file state the check ran with", async () => {
    await runCheck("/proj/a.py");
    expect(checkedContext()).toEqual({
      file: "/proj/a.py",
      python: "/venv/bin/python",
      pythonVersion: null,
      cwdLabel: "/proj",
      testsLabel: null,
      savedOnly: false,
    });
    world.saveBeforeSpawn = false;
    world.dirty = new Set(["/proj/a.py"]);
    await runCheck("/proj/a.py");
    expect(checkedContext()?.savedOnly).toBe(true);
  });
});
