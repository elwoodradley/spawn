import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../ipc", () => ({
  baseName: (p: string) => p.split("/").pop() ?? p,
  pathExists: () => Promise.resolve(true),
  getSetting: <T>(_key: string, fallback: T) => Promise.resolve(fallback),
  setSetting: () => Promise.resolve(),
}));
vi.mock("../editor/documents", () => ({
  closeDocument: () => {},
  isDirty: () => false,
  openDocument: () => Promise.resolve(),
  renameDocument: () => {},
  reveal: () => {},
  saveDocument: () => Promise.resolve(),
}));

const {
  clampHandout,
  clearHandout,
  codeTabAfterPin,
  CODE_MIN,
  HANDOUT_MIN,
  handoutFits,
  handoutMax,
  pinHandout,
  pinnedHandout,
  readHandoutInTab,

  setRecentTabsSource,
  unpinHandout,
} = await import("./handout");
const { handoutToPin } = await import("./handoutCommands");
const { outputPlacement, setOutputPlacement } = await import("./layout");
const { activeFilePath, setActiveFilePath, setTabs, tabs } = await import("./state");

const tab = (path: string) => ({ path, name: path.split("/").pop() ?? path });
const DOC = "/p/assignment.docx";

beforeEach(() => {
  clearHandout();
  setOutputPlacement("right");
  setRecentTabsSource(() => []);
  setTabs([tab("/p/sudoku.py"), tab(DOC), tab("/p/tests.py")]);
  setActiveFilePath(DOC);
});

describe("pinning a handout", () => {
  it("takes it out of the tabs and goes back to the code file used last", () => {
    setRecentTabsSource(() => [DOC, "/p/tests.py", "/p/sudoku.py"]);
    pinHandout(DOC, { available: 1600 });
    expect(pinnedHandout()).toBe(DOC);
    expect(tabs().map((t) => t.path)).toEqual(["/p/sudoku.py", "/p/tests.py"]);
    expect(activeFilePath()).toBe("/p/tests.py");
  });

  it("leaves the code tab alone when it is pinned from the tab menu", () => {
    setActiveFilePath("/p/sudoku.py");
    pinHandout(DOC, { available: 1600 });
    expect(activeFilePath()).toBe("/p/sudoku.py");
  });

  it("shows no file, so New and Open are offered, when no code is open", () => {
    setTabs([tab(DOC)]);
    pinHandout(DOC, { available: 1600 });
    expect(tabs()).toEqual([]);
    expect(activeFilePath()).toBeNull();
    expect(pinnedHandout()).toBe(DOC);
  });

  it("moves the results below the code when three columns do not fit", () => {
    pinHandout(DOC, { available: 1000 });
    expect(outputPlacement()).toBe("bottom");
  });

  it("leaves the results beside the code in a wide window", () => {
    pinHandout(DOC, { available: 1700 });
    expect(outputPlacement()).toBe("right");
  });

  it("only pins Word documents", () => {
    pinHandout("/p/sudoku.py", { available: 1600 });
    expect(pinnedHandout()).toBeNull();
  });

  it("swaps one pinned handout for another", () => {
    const other = "/p/rubric.docx";
    setTabs([...tabs(), tab(other)]);
    pinHandout(DOC, { available: 1600 });
    pinHandout(other, { available: 1600 });
    expect(pinnedHandout()).toBe(other);
    expect(tabs().some((t) => t.path === DOC)).toBe(true);
    expect(tabs().some((t) => t.path === other)).toBe(false);
  });
});

describe("unpinning", () => {
  it("restores the document when it was the only tab", () => {
    setTabs([tab(DOC)]);
    pinHandout(DOC, { available: 1200 });
    unpinHandout();
    expect(activeFilePath()).toBe(DOC);
  });

  it("prefers the last open Python file over a more recent dataset", () => {
    const csv = "/p/fruit.csv";
    setTabs([...tabs(), tab(csv)]);
    setRecentTabsSource(() => [DOC, csv, "/gone.py", "/p/tests.py"]);
    pinHandout(DOC, { available: 1200 });
    expect(activeFilePath()).toBe("/p/tests.py");
    expect(codeTabAfterPin([DOC, csv], [DOC, csv], DOC)).toBe(csv);
  });

  it("puts the handout back in a tab without leaving the code", () => {
    setActiveFilePath("/p/sudoku.py");
    pinHandout(DOC, { available: 1600 });
    unpinHandout();
    expect(pinnedHandout()).toBeNull();
    expect(tabs().map((t) => t.path)).toEqual(["/p/sudoku.py", "/p/tests.py", DOC]);
    expect(activeFilePath()).toBe("/p/sudoku.py");
  });

  it("puts the results back beside the code if pinning moved them", () => {
    pinHandout(DOC, { available: 1000 });
    unpinHandout();
    expect(outputPlacement()).toBe("right");
  });

  it("respects a results position chosen while the handout was pinned", () => {
    setOutputPlacement("bottom");
    pinHandout(DOC, { available: 1700 });
    unpinHandout();
    expect(outputPlacement()).toBe("bottom");
  });

  it("forgets the pin without a tab when the project closes", () => {
    pinHandout(DOC, { available: 1600 });
    clearHandout();
    expect(pinnedHandout()).toBeNull();
    expect(tabs().some((t) => t.path === DOC)).toBe(false);
  });
});

describe("room for the handout", () => {
  it("never squeezes the code below its minimum", () => {
    expect(clampHandout(900, 1000)).toBe(1000 - CODE_MIN);
    expect(handoutMax(1000)).toBe(1000 - CODE_MIN);
  });

  it("never goes below its own minimum", () => {
    expect(clampHandout(10, 1000)).toBe(HANDOUT_MIN);
  });

  it("does not fit in a window too narrow for both", () => {
    expect(handoutFits(HANDOUT_MIN + CODE_MIN)).toBe(true);
    expect(handoutFits(HANDOUT_MIN + CODE_MIN - 1)).toBe(false);
  });
});

describe("which document Pin Handout pins", () => {
  it("the one showing", () => {
    expect(handoutToPin(DOC, [DOC, "/p/a.py"])).toBe(DOC);
  });

  it("the only one open, when a code file is showing", () => {
    expect(handoutToPin("/p/a.py", [DOC, "/p/a.py"])).toBe(DOC);
  });

  it("none when it would have to guess between two", () => {
    expect(handoutToPin("/p/a.py", [DOC, "/p/rubric.docx", "/p/a.py"])).toBeNull();
    expect(handoutToPin("/p/a.py", ["/p/a.py"])).toBeNull();
  });
});

describe("the tab to show after pinning", () => {
  it("prefers recent use over position", () => {
    expect(codeTabAfterPin(["/a.py", "/b.py", DOC], [DOC, "/b.py", "/a.py"], DOC)).toBe("/b.py");
  });

  it("ignores other documents and closed files", () => {
    expect(codeTabAfterPin(["/a.py", "/r.docx"], ["/r.docx", "/gone.py"], DOC)).toBe("/a.py");
  });
});

describe("a window too narrow for the handout", () => {
  it("puts the document back in a tab and shows it", () => {
    setActiveFilePath("/p/sudoku.py");
    pinHandout(DOC, { available: 1600 });
    readHandoutInTab();
    expect(pinnedHandout()).toBeNull();
    expect(activeFilePath()).toBe(DOC);
    expect(tabs().some((t) => t.path === DOC)).toBe(true);
  });
});

it("reopens the pinned pane through openFile without changing a CSV selection", async () => {
  const { createRoot } = await import("solid-js");
  const { installHandout, setHandoutCollapsed, handoutCollapsed } = await import("./handout");
  const { openFile } = await import("./state");
  const dispose = createRoot((stop) => {
    installHandout();
    return stop;
  });
  try {
    const csv = "/p/fruit.csv";
    setTabs([...tabs(), tab(csv)]);
    pinHandout(DOC, { available: 1200 });
    setActiveFilePath(csv);
    setHandoutCollapsed(true);
    await openFile(DOC);
    expect(activeFilePath()).toBe(csv);
    expect(tabs().some((t) => t.path === DOC)).toBe(false);
    expect(handoutCollapsed()).toBe(false);
  } finally {
    dispose();
  }
});

it("keeps the current dataset when pinning from another tab and replacing a pin", () => {
  const other = "/p/next.docx";
  const csv = "/p/fruit.csv";
  setTabs([...tabs(), tab(csv), tab(other)]);
  setActiveFilePath(csv);
  pinHandout(DOC, { available: 960 });
  pinHandout(other, { available: 960 });
  expect(pinnedHandout()).toBe(other);
  expect(activeFilePath()).toBe(csv);
  expect(tabs().filter((t) => t.path === DOC)).toHaveLength(1);
  expect(tabs().some((t) => t.path === other)).toBe(false);
});

it("keeps a lone pin accessible after closing the last Python file and clears it on project change", async () => {
  const { createRoot } = await import("solid-js");
  const { installHandout } = await import("./handout");
  const { openFile, closeTab, setBrood, openBrood } = await import("./state");
  setBrood("/p");
  const dispose = createRoot((stop) => {
    installHandout();
    return stop;
  });
  try {
    setTabs([tab("/p/main.py"), tab(DOC)]);
    pinHandout(DOC, { available: 920 });
    await closeTab("/p/main.py");
    await openFile(DOC);
    expect(activeFilePath()).toBeNull();
    expect(tabs()).toEqual([]);
    expect(pinnedHandout()).toBe(DOC);
    openBrood("/other");
    expect(pinnedHandout()).toBeNull();
  } finally {
    dispose();
    setBrood(null);
  }
});

it.each([599, 600])("uses the measured work area at %i px when reopening a pin", async (width) => {
  const { createRoot } = await import("solid-js");
  const { installHandout, setHandoutCollapsed, handoutCollapsed } = await import("./handout");
  const { openFile } = await import("./state");
  let available = 1200;
  const dispose = createRoot((stop) => {
    installHandout(() => available);
    return stop;
  });
  try {
    for (const active of ["/p/data.csv", null]) {
      setTabs(active ? [tab(active), tab(DOC)] : [tab(DOC)]);
      setActiveFilePath(DOC);
      pinHandout(DOC, { available: 1200 });
      setHandoutCollapsed(true);
      available = width;
      await openFile(DOC);
      await openFile(DOC);
      expect(activeFilePath()).toBe(width < 600 ? DOC : active);
      expect(pinnedHandout()).toBe(width < 600 ? null : DOC);
      expect(tabs().filter((t) => t.path === DOC)).toHaveLength(width < 600 ? 1 : 0);
      if (width >= 600) expect(handoutCollapsed()).toBe(false);
      clearHandout();
    }
  } finally {
    dispose();
  }
});
