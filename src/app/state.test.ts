import { describe, expect, it, vi } from "vitest";

const existing = new Set<string>(["/home/me/course"]);

vi.mock("../ipc", () => ({
  baseName: (p: string) => p.split("/").pop() ?? p,
  pathExists: (p: string) => Promise.resolve(existing.has(p)),
  getSetting: <T>(_key: string, fallback: T) => Promise.resolve(fallback),
  setSetting: () => Promise.resolve(),
}));

const { brood, closeProject, lastCroak, leftBehind, openBrood, openRecentBrood, setTabs, tabs } =
  await import("./state");
const { addRecentBrood, recentBroods } = await import("./recent");

describe("opening a recent project", () => {
  it("opens one that still exists", async () => {
    await openRecentBrood("/home/me/course");
    expect(brood()).toBe("/home/me/course");
  });

  it("explains and forgets one that was moved or deleted", async () => {
    addRecentBrood("/home/me/gone");
    await openRecentBrood("/home/me/gone");
    expect(brood()).toBe("/home/me/course");
    expect(recentBroods()).not.toContain("/home/me/gone");
    expect(lastCroak()).toMatch(/no longer exists/);
  });
});

describe("closing a project", () => {
  it("closes its tabs and goes back to no project", async () => {
    openBrood("/home/me/course");
    setTabs([{ path: "/home/me/course/a.py", name: "a.py" }]);
    await closeProject();
    expect(tabs()).toEqual([]);
    expect(brood()).toBeNull();
  });
});

describe("switching to another project", () => {
  it("closes saved tabs that are not part of the new project", () => {
    openBrood("/home/me/course");
    setTabs([
      { path: "/home/me/course/a.py", name: "a.py" },
      { path: "/tmp/loose.py", name: "loose.py" },
      { path: "/home/me/other/b.py", name: "b.py" },
    ]);
    openBrood("/home/me/other");
    expect(tabs().map((t) => t.path)).toEqual(["/home/me/other/b.py"]);
    setTabs([]);
  });

  it("keeps tabs when the same project is opened again", () => {
    openBrood("/home/me/course");
    setTabs([{ path: "/home/me/course/a.py", name: "a.py" }]);
    openBrood("/home/me/course");
    expect(tabs()).toHaveLength(1);
    setTabs([]);
  });

  it("never closes a tab with unsaved changes, or one inside the new project", () => {
    expect(leftBehind("/p/old/a.py", "/p/new", true)).toBe(false);
    expect(leftBehind("/p/old/a.py", "/p/new", false)).toBe(true);
    expect(leftBehind("/p/new/sub/a.py", "/p/new", false)).toBe(false);
    // A sibling whose name merely starts the same is a different folder.
    expect(leftBehind("/p/new2/a.py", "/p/new", false)).toBe(true);
  });
});
