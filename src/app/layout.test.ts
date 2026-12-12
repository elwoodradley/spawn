import { describe, expect, it } from "vitest";

import {
  clampSidebar,
  OUTPUT_SHARE_DEFAULT,
  outputHeight,
  outputShare,
  resizeOutput,
  setOutputPlacement,
  setOutputShare,
  SIDEBAR_MIN,
  toggleOutputMaximized,
} from "./layout";

describe("clampSidebar", () => {
  it("keeps the sidebar between its minimum and the given maximum", () => {
    expect(clampSidebar(10, 720)).toBe(SIDEBAR_MIN);
    expect(clampSidebar(300, 720)).toBe(300);
    expect(clampSidebar(2000, 720)).toBe(720);
  });
});

describe("resizing the results from the keyboard", () => {
  it("changes their share of the width when they sit beside the code", () => {
    // The test window is 1024 wide: side by side.
    setOutputPlacement("right");
    setOutputShare(OUTPUT_SHARE_DEFAULT);
    const height = outputHeight();
    resizeOutput(100);
    expect(outputShare()).toBeGreaterThan(OUTPUT_SHARE_DEFAULT);
    expect(outputHeight()).toBe(height);
    resizeOutput(-100);
    expect(outputShare()).toBeCloseTo(OUTPUT_SHARE_DEFAULT, 5);
  });

  it("maximizes and restores beside the code", () => {
    setOutputPlacement("right");
    setOutputShare(OUTPUT_SHARE_DEFAULT);
    toggleOutputMaximized();
    expect(outputShare()).toBeGreaterThan(OUTPUT_SHARE_DEFAULT);
    toggleOutputMaximized();
    expect(outputShare()).toBe(OUTPUT_SHARE_DEFAULT);
  });

  it("changes their height when they sit below the code", () => {
    setOutputPlacement("bottom");
    const share = outputShare();
    const height = outputHeight();
    resizeOutput(40);
    expect(outputHeight()).toBeGreaterThan(height);
    expect(outputShare()).toBe(share);
    setOutputPlacement("right");
  });
});
