// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../ipc", () => ({
  baseName: (p: string) => p,
  readBytes: () => Promise.reject(new Error("not in this test")),
}));
vi.mock("../app/handout", () => ({}));
vi.mock("./docx", () => ({}));
vi.mock("./find", () => ({}));
vi.mock("./DocxView.css", () => ({}));

const { nextZoom, unreadable, ZOOM_MAX, ZOOM_MIN } = await import("./DocxView");

describe("document zoom", () => {
  it("moves in steps of ten", () => {
    expect(nextZoom(100, 1)).toBe(110);
    expect(nextZoom(100, -1)).toBe(90);
  });

  it("stops at its limits", () => {
    expect(nextZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX);
    expect(nextZoom(ZOOM_MIN, -1)).toBe(ZOOM_MIN);
  });

  it("gets back onto the grid from an odd value", () => {
    expect(nextZoom(104, 1)).toBe(110);
  });
});

describe("a document that cannot be opened", () => {
  it("names the usual causes and keeps the detail", () => {
    const text = unreadable("assignment.docx", new Error("Can't find end of central directory"));
    expect(text).toContain("SPAWN could not open assignment.docx");
    expect(text).toContain("moved or deleted");
    expect(text).toContain("central directory");
  });
});
