import { describe, expect, it, vi } from "vitest";

vi.mock("../ipc", () => ({
  baseName: (p: string) => p.split(/[\\/]/).pop() ?? p,
  dirName: (p: string) => p.replace(/[\\/][^\\/]*$/, ""),
}));
vi.mock("../app/state", () => ({}));
vi.mock("../app/toast", () => ({}));
vi.mock("../editor/documents", () => ({ dirtyPaths: () => new Set<string>() }));
vi.mock("./store", () => ({}));

const {
  beginRename,
  cancelEdit,
  deletePrompt,
  editDraft,
  setEditDraft,
  treeEdit,
  undoubleExtension,
} = await import("./ops");

describe("the delete prompt", () => {
  it("says a file is gone for good and does not go to the Trash", () => {
    const text = deletePrompt("/p/hello.py", false, []);
    expect(text).toContain("Delete hello.py for good?");
    expect(text).toContain("not go to the Trash");
    expect(text).not.toContain("not saved");
  });

  it("says a folder takes everything inside it", () => {
    expect(deletePrompt("/p/data", true, [])).toContain("the folder data and everything inside it");
  });

  it("warns about unsaved changes in the file or inside the folder", () => {
    expect(deletePrompt("/p/hello.py", false, ["/p/hello.py"])).toContain("not saved");
    expect(deletePrompt("/p/data", true, ["/p/data/a.py"])).toContain("not saved");
  });

  it("does not warn about unsaved changes somewhere else", () => {
    expect(deletePrompt("/p/data", true, ["/p/data2/a.py", "/p/b.py"])).not.toContain("not saved");
  });
});

describe("the name being typed", () => {
  it("starts as the current name and is kept apart from the box that shows it", () => {
    beginRename("/p/hello.py");
    expect(editDraft()).toBe("hello.py");
    // The file list is redrawn under the box whenever a file changes on
    // disk. What was typed must survive that, so it is not stored in the box.
    setEditDraft("gree");
    expect(treeEdit()?.initial).toBe("hello.py");
    expect(editDraft()).toBe("gree");
  });

  it("is emptied when the edit ends", () => {
    beginRename("/p/hello.py");
    setEditDraft("x");
    cancelEdit();
    expect(treeEdit()).toBeNull();
    expect(editDraft()).toBe("");
  });
});

describe("a new file's name", () => {
  it("keeps one extension when the whole name was typed over the suggestion", () => {
    expect(undoubleExtension("notes.py.py")).toBe("notes.py");
    expect(undoubleExtension("data.csv.csv")).toBe("data.csv");
  });

  it("leaves ordinary names alone", () => {
    expect(undoubleExtension("notes.py")).toBe("notes.py");
    expect(undoubleExtension("archive.tar.gz")).toBe("archive.tar.gz");
    expect(undoubleExtension("happy.pypy")).toBe("happy.pypy");
    expect(undoubleExtension("notes")).toBe("notes");
  });
});
