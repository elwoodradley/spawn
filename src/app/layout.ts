/** Pane sizes and visibility. Persisted in the clutch. */
import { createSignal } from "solid-js";

export const SIDEBAR_MIN = 160;
export const OUTPUT_MIN = 80;
export const SIDEBAR_DEFAULT = 260;
export const OUTPUT_DEFAULT = 240;
/** Keyboard resize step in pixels. */
export const RESIZE_STEP = 48;

const [sidebarWidth, setSidebarWidth] = createSignal(SIDEBAR_DEFAULT);
const [outputHeight, setOutputHeight] = createSignal(OUTPUT_DEFAULT);
/** Share of the work area the results take when they sit beside the code. */
export const OUTPUT_SHARE_DEFAULT = 0.5;
const [outputShare, setOutputShareRaw] = createSignal(OUTPUT_SHARE_DEFAULT);
/** Below this window width the results go under the code instead of beside it. */
export const SIDE_BY_SIDE_MIN = 900;
const [windowWidth, setWindowWidth] = createSignal(globalThis.innerWidth || 1280);
if (typeof window !== "undefined") {
  window.addEventListener("resize", () => setWindowWidth(window.innerWidth));
}

const OUTPUT_SHARE_MIN = 0.2;
const OUTPUT_SHARE_MAX = 0.8;
export function clampShare(share: number): number {
  return Math.max(OUTPUT_SHARE_MIN, Math.min(share, OUTPUT_SHARE_MAX));
}
export function setOutputShare(share: number): void {
  setOutputShareRaw(clampShare(share));
}
/** Where the student wants the results: beside the code or under it. */
export type OutputPlacement = "right" | "bottom";
const [outputPlacement, setOutputPlacement] = createSignal<OutputPlacement>("right");
export { outputPlacement, setOutputPlacement };

/** Whether the window is wide enough to put the results beside the code. */
export function canPlaceBeside(width: number = windowWidth()): boolean {
  return width >= SIDE_BY_SIDE_MIN;
}

/**
 * Where the results are drawn now: the chosen placement, except that a
 * window too narrow for two columns always stacks them.
 */
export function outputSide(
  width: number = windowWidth(),
  placement: OutputPlacement = outputPlacement(),
): OutputPlacement {
  return placement === "right" && canPlaceBeside(width) ? "right" : "bottom";
}

export function toggleOutputPlacement(): void {
  setOutputVisible(true);
  setOutputPlacement(outputPlacement() === "right" ? "bottom" : "right");
}
const [sidebarVisible, setSidebarVisible] = createSignal(false);
const [outputVisible, setOutputVisible] = createSignal(true);

export type SidebarTab = "brood" | "pool";
const [sidebarTab, setSidebarTab] = createSignal<SidebarTab>("brood");

export {
  sidebarTab,
  setSidebarTab,
  sidebarWidth,
  setSidebarWidth,
  outputHeight,
  setOutputHeight,
  outputShare,
  sidebarVisible,
  setSidebarVisible,
  outputVisible,
  setOutputVisible,
};

export function clampSidebar(width: number, max: number): number {
  return Math.max(SIDEBAR_MIN, Math.min(width, max));
}

export function clampOutput(height: number, max: number): number {
  return Math.max(OUTPUT_MIN, Math.min(height, max));
}

/** The largest the output panel may be: most of the window, never all of it. */
export function outputMax(): number {
  return Math.max(OUTPUT_MIN, (globalThis.innerHeight || 800) * 0.8);
}

export function resizeOutput(delta: number): void {
  setOutputVisible(true);
  // Beside the code the results have a share of the width, not a height.
  if (outputSide() === "right") {
    const width = globalThis.innerWidth || 1280;
    setOutputShare(outputShare() + delta / width);
    return;
  }
  setOutputHeight(clampOutput(outputHeight() + delta, outputMax()));
}

/** Flip between a tall output and the default height. */
export function toggleOutputMaximized(): void {
  setOutputVisible(true);
  if (outputSide() === "right") {
    setOutputShare(
      outputShare() >= OUTPUT_SHARE_MAX - 0.01 ? OUTPUT_SHARE_DEFAULT : OUTPUT_SHARE_MAX,
    );
    return;
  }
  const tall = outputMax();
  setOutputHeight(outputHeight() >= tall - 1 ? OUTPUT_DEFAULT : tall);
}
