/**
 * The clutch: a saved session. Which brood is open, which tabs, which one is
 * active, and how the panes are sized. Restored at startup, saved whenever
 * any of it changes.
 */
import { createEffect, on } from "solid-js";

import { getSetting, launchPaths, pathExists, setSetting } from "../ipc";
import {
  clampShare,
  outputHeight,
  outputPlacement,
  outputShare,
  outputVisible,
  setOutputHeight,
  setOutputPlacement,
  setOutputShare,
  setOutputVisible,
  setSidebarTab,
  setSidebarVisible,
  setSidebarWidth,
  sidebarTab,
  sidebarVisible,
  sidebarWidth,
  type OutputPlacement,
  type SidebarTab,
} from "./layout";
import {
  HANDOUT_DEFAULT,
  handoutCollapsed,
  handoutWidth,
  pinHandout,
  pinnedHandout,
  restoreHandoutWidth,
  setHandoutCollapsed,
} from "./handout";
import { activeFilePath, brood, openBrood, openFile, tabs } from "./state";

const KEY = "clutch";

export interface Clutch {
  brood: string | null;
  tabs: string[];
  active: string | null;
  sidebarWidth: number;
  outputHeight: number;
  /** Share of the width the results take when beside the code (0.2 to 0.8). */
  outputShare: number;
  /** Results beside the code or under it, as last chosen. */
  outputPlacement: OutputPlacement;
  sidebarVisible: boolean;
  outputVisible: boolean;
  /** Which sidebar tab was showing: the brood tree or the pool's variables. */
  sidebarTab: SidebarTab;
  /** The Word document pinned beside the code, if any, and its pane. */
  handout: string | null;
  handoutWidth: number;
  handoutCollapsed: boolean;
}

export const EMPTY_CLUTCH: Clutch = {
  brood: null,
  tabs: [],
  active: null,
  sidebarWidth: 260,
  outputHeight: 240,
  outputShare: 0.5,
  outputPlacement: "right",
  // The file tree starts closed: a beginner's first project is one file.
  sidebarVisible: false,
  outputVisible: true,
  sidebarTab: "brood",
  handout: null,
  handoutWidth: HANDOUT_DEFAULT,
  handoutCollapsed: false,
};

/** Accept whatever was on disk; anything malformed falls back to defaults. */
export function normalizeClutch(input: unknown): Clutch {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
  const num = (v: unknown, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? v : fallback;
  const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  return {
    brood: str(raw.brood),
    tabs: Array.isArray(raw.tabs) ? raw.tabs.filter((t): t is string => typeof t === "string") : [],
    active: str(raw.active),
    sidebarWidth: num(raw.sidebarWidth, EMPTY_CLUTCH.sidebarWidth),
    outputHeight: num(raw.outputHeight, EMPTY_CLUTCH.outputHeight),
    outputShare: clampShare(num(raw.outputShare, EMPTY_CLUTCH.outputShare)),
    outputPlacement: raw.outputPlacement === "bottom" ? "bottom" : "right",
    sidebarVisible: bool(raw.sidebarVisible, EMPTY_CLUTCH.sidebarVisible),
    outputVisible: bool(raw.outputVisible, true),
    sidebarTab: raw.sidebarTab === "pool" ? "pool" : "brood",
    handout: str(raw.handout),
    handoutWidth: num(raw.handoutWidth, EMPTY_CLUTCH.handoutWidth),
    handoutCollapsed: bool(raw.handoutCollapsed, false),
  };
}

export function snapshotClutch(): Clutch {
  return {
    brood: brood(),
    tabs: tabs().map((t) => t.path),
    active: activeFilePath(),
    sidebarWidth: sidebarWidth(),
    outputHeight: outputHeight(),
    outputShare: outputShare(),
    outputPlacement: outputPlacement(),
    sidebarVisible: sidebarVisible(),
    outputVisible: outputVisible(),
    sidebarTab: sidebarTab(),
    handout: pinnedHandout(),
    handoutWidth: handoutWidth(),
    handoutCollapsed: handoutCollapsed(),
  };
}

export async function restoreClutch(
  openPaths: (paths: readonly string[]) => Promise<void>,
): Promise<void> {
  const clutch = normalizeClutch(await getSetting<unknown>(KEY, null));
  setSidebarWidth(clutch.sidebarWidth);
  setOutputHeight(clutch.outputHeight);
  setOutputShare(clutch.outputShare);
  setOutputPlacement(clutch.outputPlacement);
  setSidebarVisible(clutch.sidebarVisible);
  setOutputVisible(clutch.outputVisible);
  setSidebarTab(clutch.sidebarTab);

  if (clutch.brood && (await pathExists(clutch.brood))) {
    openBrood(clutch.brood);
  }
  for (const path of clutch.tabs) {
    if (await pathExists(path)) await openFile(path);
  }
  if (clutch.active && (await pathExists(clutch.active))) {
    await openFile(clutch.active);
  }
  // Last, so the handout leaves the restored tabs and the code tab that was
  // showing stays in front. A handout that has since been moved or deleted
  // is simply not pinned again.
  restoreHandoutWidth(clutch.handoutWidth);
  if (clutch.handout && (await pathExists(clutch.handout))) {
    pinHandout(clutch.handout);
    setHandoutCollapsed(clutch.handoutCollapsed);
  }

  // Launch arguments take precedence over the restored active tab. Autosave
  // starts later and defers its first run, so persist a real change here.
  const paths = await launchPaths();
  if (!paths.length) return;
  const restored = snapshotClutch();
  await openPaths(paths);
  const launched = snapshotClutch();
  if (JSON.stringify(launched) !== JSON.stringify(restored)) {
    await setSetting(KEY, launched);
  }
}

/** Save the clutch whenever any part of it changes. Call once, inside a root. */
export function autosaveClutch(): void {
  createEffect(
    on(
      [
        brood,
        tabs,
        activeFilePath,
        sidebarWidth,
        outputHeight,
        outputShare,
        outputPlacement,
        sidebarVisible,
        outputVisible,
        sidebarTab,
        pinnedHandout,
        handoutWidth,
        handoutCollapsed,
      ],
      () => {
        void setSetting(KEY, snapshotClutch());
      },
      { defer: true },
    ),
  );
}
