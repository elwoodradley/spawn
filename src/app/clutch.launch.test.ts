import { beforeEach, expect, it, vi } from "vitest";
import { createRoot } from "solid-js";

import { autosaveClutch, EMPTY_CLUTCH, restoreClutch, snapshotClutch, type Clutch } from "./clutch";
import { openDropped } from "./window";
import { setActiveFilePath, setBrood, setPinnedHandout, setTabs } from "./state";
import { setSidebarWidth } from "./layout";

let disk: Clutch | null;
let args: string[];
const save = vi.fn();
vi.mock("../ipc", () => ({
  baseName: (path: string) => path.split("/").at(-1),
  getSetting: () => Promise.resolve(disk),
  setSetting: (key: string, value: Clutch) => {
    if (key === "clutch") {
      save(value);
      disk = value;
    }
    return Promise.resolve();
  },
  pathExists: () => Promise.resolve(true),
  launchPaths: () => Promise.resolve(args),
  isDirectory: (path: string) => {
    if (path === "/missing") return Promise.reject(new Error("gone"));
    return Promise.resolve(path === "/project");
  },
}));
vi.mock("../editor/documents", () => ({
  openDocument: (path: string) => {
    if (path === "/unreadable.py") return Promise.reject(new Error("denied"));
    return Promise.resolve();
  },
  closeDocument: () => {},
  isDirty: () => false,
}));
vi.mock("../spawn/controller", () => ({ spawnStatus: () => "idle" }));

function resetWindow() {
  setTabs([]);
  setActiveFilePath(null);
  setBrood(null);
  setPinnedHandout(null);
  args = [];
}

beforeEach(() => {
  resetWindow();
  disk = null;
  save.mockClear();
});

it("persists a launch-only session once and restores it without arguments", async () => {
  args = ["/project", "/project/main.py"];
  await restoreClutch(openDropped);
  const dispose = createRoot((stop) => {
    autosaveClutch();
    return stop;
  });
  dispose();
  expect(disk).toMatchObject({ brood: "/project", active: args[1], tabs: [args[1]] });
  resetWindow();
  await restoreClutch(openDropped);
  expect(snapshotClutch()).toEqual(disk);
  expect(save).toHaveBeenCalledTimes(1);
});

it("saves a standalone launch file", async () => {
  args = ["/π file.py"];
  await restoreClutch(openDropped);
  expect(disk).toMatchObject({ brood: null, active: args[0] });
});

it("keeps the layout, tabs and pinned handout when launch changes the active tab", async () => {
  disk = {
    ...EMPTY_CLUTCH,
    brood: "/project",
    tabs: ["/a.py", "/b.py"],
    active: "/b.py",
    sidebarWidth: 308,
    sidebarVisible: true,
    handout: "/notes.docx",
    handoutCollapsed: true,
    outputPlacement: "bottom",
    outputHeight: 320,
  };
  const original = disk;
  args = ["/a.py"];
  await restoreClutch(openDropped);
  expect(disk).toEqual({ ...original, active: "/a.py" });
  const dispose = createRoot((stop) => {
    autosaveClutch();
    return stop;
  });
  try {
    setSidebarWidth(333);
    expect(disk.sidebarWidth).toBe(333);
    expect(save).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
  }
});

it("keeps the welcome screen on an empty launch", async () => {
  await restoreClutch(openDropped);
  expect(save).not.toHaveBeenCalled();
  expect(snapshotClutch().brood).toBeNull();
});

it("does not rewrite a restored session for missing, unreadable or unchanged paths", async () => {
  disk = { ...EMPTY_CLUTCH, active: "/a.py", tabs: ["/a.py"] };
  args = ["/missing", "/unreadable.py", "/a.py"];
  await restoreClutch(openDropped);
  expect(save).not.toHaveBeenCalled();
});

it("does not save a partial session when launch initialization fails", async () => {
  disk = { ...EMPTY_CLUTCH, active: "/old.py", tabs: ["/old.py"] };
  args = ["/project"];
  await expect(
    restoreClutch(async (paths) => {
      await openDropped(paths);
      throw new Error("startup interrupted");
    }),
  ).rejects.toThrow("startup interrupted");
  expect(save).not.toHaveBeenCalled();
  expect(disk.active).toBe("/old.py");
});
