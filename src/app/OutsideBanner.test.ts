// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../env/store", () => ({}));
vi.mock("../ipc", () => ({}));
vi.mock("../viewer/docx", () => ({}));
vi.mock("../lsp/MissingBanner.css", () => ({}));
vi.mock("./state", () => ({}));

const { outsideProject } = await import("./OutsideBanner");

describe("a file that is not part of the open project", () => {
  it("is one in another folder", () => {
    expect(outsideProject("/b/first_model.py", "/a")).toBe(true);
  });

  it("is not one inside the project, however deep", () => {
    expect(outsideProject("/a/x.py", "/a")).toBe(false);
    expect(outsideProject("/a/sub/x.py", "/a")).toBe(false);
  });

  it("is one in a sibling folder whose name starts the same", () => {
    expect(outsideProject("/a2/x.py", "/a")).toBe(true);
  });

  it("never applies with no project or no file", () => {
    expect(outsideProject("/b/x.py", null)).toBe(false);
    expect(outsideProject(null, "/a")).toBe(false);
  });
});
