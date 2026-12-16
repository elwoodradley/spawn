// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("./Splitter.css", () => ({}));

const { KEY_STEP, keyDelta } = await import("./Splitter");

describe("resizing a divider from the keyboard", () => {
  it("moves a vertical divider with Left and Right", () => {
    expect(keyDelta("vertical", "ArrowLeft")).toBe(-KEY_STEP);
    expect(keyDelta("vertical", "ArrowRight")).toBe(KEY_STEP);
    expect(keyDelta("vertical", "ArrowUp")).toBeNull();
  });

  it("moves a horizontal divider with Up and Down", () => {
    expect(keyDelta("horizontal", "ArrowUp")).toBe(-KEY_STEP);
    expect(keyDelta("horizontal", "ArrowDown")).toBe(KEY_STEP);
    expect(keyDelta("horizontal", "ArrowLeft")).toBeNull();
  });

  it("ignores every other key", () => {
    expect(keyDelta("vertical", "a")).toBeNull();
  });
});
