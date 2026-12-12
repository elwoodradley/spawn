// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../ipc", () => ({ baseName: (p: string) => p.split("/").pop() ?? p }));
vi.mock("../app/state", () => ({ activeFilePath: () => null, openFile: () => {} }));
vi.mock("../ui/ContextMenu", () => ({ showContextMenu: () => {} }));
vi.mock("./ops", () => ({}));
vi.mock("./store", () => ({}));
vi.mock("./tree", () => ({}));

const { nameSelection } = await import("./FileTree");

describe("the selection in the file-name box", () => {
  it("selects the name and leaves the extension in a fresh box", () => {
    expect(nameSelection("untitled.py", "untitled.py", null)).toEqual({ start: 0, end: 8 });
    expect(nameSelection("new-folder", "new-folder", null)).toEqual({ start: 0, end: 10 });
  });

  it("puts the cursor back where it was when the box is rebuilt while typing", () => {
    // "tick|.py": three more letters must land before the extension.
    expect(nameSelection("tick.py", "untitled.py", { start: 4, end: 4 })).toEqual({
      start: 4,
      end: 4,
    });
  });

  it("never points past the end of the text", () => {
    expect(nameSelection("ab", "untitled.py", { start: 9, end: 9 })).toEqual({ start: 2, end: 2 });
  });

  it("ignores a cursor left over from an earlier edit", () => {
    expect(nameSelection("hello.py", "hello.py", { start: 3, end: 3 })).toEqual({
      start: 0,
      end: 5,
    });
  });
});
