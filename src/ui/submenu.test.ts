import { describe, expect, it } from "vitest";
import { submenuPosition } from "./submenu";

describe("submenu placement", () => {
  const theme = { left: 244, right: 670, top: 516 };
  const menu = { width: 220, height: 86 };

  it("opens Theme on the left in a half-width Mac window", () => {
    expect(submenuPosition(theme, menu, 734, 880)).toEqual({ left: 24, top: 512 });
  });

  it("returns to the right when the window grows", () => {
    expect(submenuPosition(theme, menu, 1280, 880).left).toBe(670);
  });

  it("keeps the submenu in a short tile even when neither side fits", () => {
    const row = { left: 128, right: 409, top: 430 };
    expect(submenuPosition(row, menu, 416, 480)).toEqual({ left: 4, top: 390 });
  });

  it("keeps the first submenu reachable when the parent starts at the left edge", () => {
    const row = { left: 3, right: 225, top: 3 };
    expect(submenuPosition(row, { width: 290, height: 360 }, 416, 480)).toEqual({
      left: 122,
      top: 4,
    });
  });
});
