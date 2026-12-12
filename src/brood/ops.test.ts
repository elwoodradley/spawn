import { describe, expect, it, vi } from "vitest";

vi.mock("../ipc", () => ({
  baseName: (p: string) => p.split(/[\\/]/).pop() ?? p,
  dirName: (p: string) => p.replace(/[\\/][^\\/]*$/, ""),
}));
vi.mock("../app/state", () => ({}));
vi.mock("../app/toast", () => ({}));
vi.mock("../editor/documents", () => ({ dirtyPaths: () => new Set<string>() }));
vi.mock("./store", () => ({}));

const { deletePrompt } = await import("./ops");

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
