/**
 * The pinned handout: one Word document docked to the left of the code, so an
 * assignment stays in view while its files are edited and run.
 *
 * A handout is still an ordinary read-only tab until it is pinned. Pinning
 * takes it out of the tab strip and into its own pane; unpinning puts the
 * tab back. The pane keeps its own scroll position, search and zoom, because
 * it stays mounted while code tabs come and go.
 */
import { createEffect, createSignal, on } from "solid-js";

import { isViewerPath } from "../viewer/docx";
import {
  canPlaceBeside,
  outputPlacement,
  setOutputPlacement,
  type OutputPlacement,
} from "./layout";
import { activeFilePath, brood, setActiveFilePath, setTabs, tabs } from "./state";
import { baseName } from "../ipc";

export const HANDOUT_DEFAULT = 380;
export const HANDOUT_MIN = 240;
/** The code never gets less than this, however wide the handout is dragged. */
export const CODE_MIN = 360;
/** One press of an arrow key on the divider, or of a resize command. */
export const HANDOUT_STEP = 32;

const [pinnedHandout, setPinnedHandout] = createSignal<string | null>(null);
const [handoutWidth, setHandoutWidthRaw] = createSignal(HANDOUT_DEFAULT);
const [handoutCollapsed, setHandoutCollapsed] = createSignal(false);
export { pinnedHandout, handoutWidth, handoutCollapsed, setHandoutCollapsed };

/**
 * Where the results were before the handout took a column, so unpinning can
 * put them back. Null when pinning did not move them.
 */
let placementBefore: OutputPlacement | null = null;

/** The widest the handout may be in a work area `available` pixels wide. */
export function handoutMax(available: number): number {
  return Math.max(HANDOUT_MIN, available - CODE_MIN);
}

export function clampHandout(width: number, available: number): number {
  return Math.round(Math.max(HANDOUT_MIN, Math.min(width, handoutMax(available))));
}

/** Is there room for the handout and a usable editor side by side? */
export function handoutFits(available: number): boolean {
  return available >= HANDOUT_MIN + CODE_MIN;
}

export function setHandoutWidth(width: number, available: number): void {
  setHandoutWidthRaw(clampHandout(width, available));
}

/** For restoring a saved session: no clamping until the window is known. */
export function restoreHandoutWidth(width: number): void {
  setHandoutWidthRaw(Math.max(HANDOUT_MIN, Math.round(width)));
}

/**
 * Which tab to show when a handout leaves the strip: prefer the most recent
 * open Python file, then another text file, else nothing (the editor then offers New and
 * Open).
 */
export function codeTabAfterPin(
  open: readonly string[],
  recent: readonly string[],
  handout: string,
): string | null {
  const code = (path: string) => path !== handout && !isViewerPath(path);
  const candidates = [...recent.filter((p) => open.includes(p)), ...open].filter(code);
  return candidates.find((p) => /\.pyw?$/i.test(p)) ?? candidates[0] ?? null;
}

/** Most recent first; set by the tab strip, which owns that history. */
let recentTabs: () => readonly string[] = () => [];
export function setRecentTabsSource(source: () => readonly string[]): void {
  recentTabs = source;
}

export interface PinOptions {
  /** The work area's width, to decide whether the results must move below. */
  available?: number;
}

/** Dock `path` on the left. A handout already pinned goes back to its tab. */
export function pinHandout(path: string, options: PinOptions = {}): void {
  if (!isViewerPath(path) || pinnedHandout() === path) return;
  if (pinnedHandout() !== null) unpinHandout(false);
  const open = tabs().map((t) => t.path);
  const next = codeTabAfterPin(open, recentTabs(), path);
  setTabs(tabs().filter((t) => t.path !== path));
  if (activeFilePath() === path || activeFilePath() === null) setActiveFilePath(next);
  // Three columns (handout, code, results) need a wide window. When there is
  // not one, the results start below the code; unpinning puts them back.
  placementBefore = null;
  const width = options.available ?? globalThis.innerWidth ?? 1280;
  if (outputPlacement() === "right" && !canPlaceBeside(width - handoutWidth())) {
    placementBefore = "right";
    setOutputPlacement("bottom");
  }
  setHandoutCollapsed(false);
  setPinnedHandout(path);
}

/**
 * Keep the active file in view, or show the restored tab in an empty editor.
 * Replacing one pin with another must not activate the previous document.
 */
export function unpinHandout(activateIfEmpty = true): void {
  const path = pinnedHandout();
  if (path === null) return;
  setPinnedHandout(null);
  if (!tabs().some((t) => t.path === path)) {
    setTabs([...tabs(), { path, name: baseName(path) }]);
  }
  if (activateIfEmpty && activeFilePath() === null) setActiveFilePath(path);
  // Only undo what pinning did, and only if the student has not chosen
  // another arrangement since.
  if (placementBefore !== null && outputPlacement() === "bottom") {
    setOutputPlacement(placementBefore);
  }
  placementBefore = null;
}

/**
 * The window is too narrow for a handout beside the code. The document must
 * still be readable, so it goes back to a tab and that tab is shown.
 */
export function readHandoutInTab(): void {
  const path = pinnedHandout();
  if (path === null) return;
  unpinHandout();
  setActiveFilePath(path);
}

/** Forget the pin without restoring a tab: its project has gone. */
export function clearHandout(): void {
  setPinnedHandout(null);
  placementBefore = null;
}

/**
 * The pinned document was opened again (from Files, a recent list or a
 * drop). It is already on screen, so it does not get a second copy in a tab:
 * the pane is shown and the code stays where it was.
 */
export function reopenPinned(): void {
  const path = pinnedHandout();
  if (path === null || !tabs().some((t) => t.path === path)) return;
  const open = tabs()
    .map((t) => t.path)
    .filter((p) => p !== path);
  setTabs(tabs().filter((t) => t.path !== path));
  if (activeFilePath() === path) setActiveFilePath(codeTabAfterPin(open, recentTabs(), path));
  setHandoutCollapsed(false);
}

export function installHandout(): void {
  // The pin belongs to a project; it does not follow into another one.
  createEffect(on(brood, () => clearHandout(), { defer: true }));
  createEffect(on(tabs, () => reopenPinned(), { defer: true }));
}
