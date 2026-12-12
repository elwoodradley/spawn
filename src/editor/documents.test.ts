// @vitest-environment jsdom
import { EditorView } from "@codemirror/view";
import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = new Map<string, string>();

vi.mock("../ipc", () => ({
  readBytes: (path: string) => Promise.resolve(new TextEncoder().encode(disk.get(path) ?? "")),
  // No modification times, so every sync compares content.
  fileInfo: (path: string) =>
    Promise.resolve({ size: (disk.get(path) ?? "").length, modified: null }),
  baseName: (path: string) => path.split("/").pop() ?? path,
  writeText: (path: string, text: string) => {
    disk.set(path, text);
    return Promise.resolve();
  },
  getSetting: <T>(_key: string, fallback: T) => Promise.resolve(fallback),
  setSetting: () => Promise.resolve(),
  listUserThemes: () => Promise.resolve([]),
  readUserTheme: () => Promise.resolve(""),
  userThemesDir: () => Promise.resolve("/themes"),
}));

const {
  closeDocument,
  getDocument,
  isDirty,
  openDocument,
  renameDocument,
  saveDocument,
  syncFromDisk,
} = await import("./documents");
const { setActiveView } = await import("./view");

// jsdom has no layout; give CodeMirror's measuring code inert rectangles.
const emptyRect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
Range.prototype.getClientRects = () =>
  ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => ({ ...emptyRect, toJSON: () => emptyRect });

beforeEach(() => disk.clear());

describe("a renamed open document", () => {
  it("keeps tracking edits and saves them to the new path", async () => {
    disk.set("/p/old.py", "x = 1\n");
    const entry = await openDocument("/p/old.py");
    const view = new EditorView({ parent: document.body, state: entry.state });

    renameDocument("/p/old.py", "/p/new.py");
    view.dispatch({ changes: { from: 4, to: 5, insert: "2" } });

    expect(isDirty("/p/new.py")).toBe(true);
    expect(getDocument("/p/new.py")?.state.doc.toString()).toBe("x = 2\n");
    await saveDocument("/p/new.py");
    expect(disk.get("/p/new.py")).toBe("x = 2\n");
    expect(isDirty("/p/new.py")).toBe(false);

    view.destroy();
    closeDocument("/p/new.py");
  });
});

describe("saving", () => {
  it("stays unsaved when typing continues while the write is in flight", async () => {
    disk.set("/p/a.py", "a\n");
    const entry = await openDocument("/p/a.py");
    const view = new EditorView({ parent: document.body, state: entry.state });
    view.dispatch({ changes: { from: 0, insert: "b" } });

    const saving = saveDocument("/p/a.py");
    view.dispatch({ changes: { from: 0, insert: "c" } });
    await saving;

    expect(disk.get("/p/a.py")).toBe("ba\n");
    expect(isDirty("/p/a.py")).toBe(true);
    view.destroy();
    closeDocument("/p/a.py");
  });
});

describe("changes made outside SPAWN", () => {
  it("reloads a document without unsaved edits", async () => {
    disk.set("/p/a.py", "old\n");
    const entry = await openDocument("/p/a.py");
    const view = new EditorView({ parent: document.body, state: entry.state });
    setActiveView(view);

    disk.set("/p/a.py", "new\n");
    expect(await syncFromDisk("/p/a.py")).toBe("reloaded");
    expect(view.state.doc.toString()).toBe("new\n");
    expect(isDirty("/p/a.py")).toBe(false);
    expect(await syncFromDisk("/p/a.py")).toBe("same");

    setActiveView(null);
    view.destroy();
    closeDocument("/p/a.py");
  });

  it("keeps unsaved edits and reports the conflict once", async () => {
    disk.set("/p/b.py", "old\n");
    const entry = await openDocument("/p/b.py");
    const view = new EditorView({ parent: document.body, state: entry.state });
    view.dispatch({ changes: { from: 0, insert: "mine " } });

    disk.set("/p/b.py", "theirs\n");
    expect(await syncFromDisk("/p/b.py")).toBe("conflict");
    expect(await syncFromDisk("/p/b.py")).toBe("same");
    expect(view.state.doc.toString()).toBe("mine old\n");
    expect(isDirty("/p/b.py")).toBe(true);

    view.destroy();
    closeDocument("/p/b.py");
  });

  it("ignores its own save", async () => {
    disk.set("/p/c.py", "x\n");
    const entry = await openDocument("/p/c.py");
    const view = new EditorView({ parent: document.body, state: entry.state });
    view.dispatch({ changes: { from: 0, insert: "y" } });
    await saveDocument("/p/c.py");
    expect(await syncFromDisk("/p/c.py")).toBe("same");
    view.destroy();
    closeDocument("/p/c.py");
  });
});

describe("line endings", () => {
  it("saves a CRLF file with CRLF and is clean after undoing an edit", async () => {
    disk.set("/p/win.py", "a = 1\r\nb = 2\r\n");
    const entry = await openDocument("/p/win.py");
    const view = new EditorView({ parent: document.body, state: entry.state });

    view.dispatch({ changes: { from: 0, insert: "#" } });
    expect(isDirty("/p/win.py")).toBe(true);
    view.dispatch({ changes: { from: 0, to: 1 } });
    expect(isDirty("/p/win.py")).toBe(false);

    view.dispatch({ changes: { from: 0, insert: "# x\n" } });
    await saveDocument("/p/win.py");
    expect(disk.get("/p/win.py")).toBe("# x\r\na = 1\r\nb = 2\r\n");

    view.destroy();
    closeDocument("/p/win.py");
  });
});

describe("save-time clean-ups", () => {
  const all = { trimTrailingWhitespace: true, insertFinalNewline: true };

  it("leaves the cursor where it was", async () => {
    const { EditorSelection, EditorState } = await import("@codemirror/state");
    const { saveTransformChanges } = await import("./documents");
    const start = EditorState.create({
      doc: "a = 1  \nprint(a)",
      selection: EditorSelection.cursor(11),
    });
    const next = start.update({ changes: saveTransformChanges(start.doc, all) }).state;
    expect(next.doc.toString()).toBe("a = 1\nprint(a)\n");
    // Two blanks before it were removed; it is still between "pri" and "nt".
    expect(next.selection.main.head).toBe(9);
    expect(next.doc.sliceString(6, 9)).toBe("pri");
  });

  it("keeps a cursor at the very end on the last line of code", async () => {
    const { EditorSelection, EditorState } = await import("@codemirror/state");
    const { saveTransformChanges } = await import("./documents");
    const start = EditorState.create({ doc: "x = 1", selection: EditorSelection.cursor(5) });
    const next = start.update({ changes: saveTransformChanges(start.doc, all) }).state;
    expect(next.doc.toString()).toBe("x = 1\n");
    expect(next.selection.main.head).toBe(5);
  });

  it("changes nothing when there is nothing to clean", async () => {
    const { EditorState } = await import("@codemirror/state");
    const { saveTransformChanges } = await import("./documents");
    expect(saveTransformChanges(EditorState.create({ doc: "x = 1\n" }).doc, all)).toEqual([]);
    expect(saveTransformChanges(EditorState.create({ doc: "" }).doc, all)).toEqual([]);
    const off = { trimTrailingWhitespace: false, insertFinalNewline: false };
    expect(saveTransformChanges(EditorState.create({ doc: "x  " }).doc, off)).toEqual([]);
  });

  it("replaces only the part of a reloaded file that differs", async () => {
    const { minimalReplace } = await import("./documents");
    expect(minimalReplace("abc def ghi", "abc XYZ ghi")).toEqual({ from: 4, to: 7, insert: "XYZ" });
    expect(minimalReplace("aaa", "aaaa")).toEqual({ from: 3, to: 3, insert: "a" });
    expect(minimalReplace("same", "same")).toEqual({ from: 4, to: 4, insert: "" });
  });
});
