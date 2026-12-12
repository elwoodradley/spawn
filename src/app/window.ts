/**
 * Window-level hooks: refuse to close with unsaved work, and accept files or
 * folders dropped from the desktop.
 */
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createSignal } from "solid-js";

import { dirtyPaths } from "../editor/documents";
import { spawnStatus } from "../spawn/controller";
import { confirm, isDirectory } from "../ipc";
import { openBrood, openFile, setLastCroak } from "./state";

const [dropHover, setDropHover] = createSignal(false);
export { dropHover };

/** Quit now, or ask first when something is unsaved. */
export async function requestQuit(): Promise<void> {
  const dirty = dirtyPaths().size;
  if (dirty > 0) {
    const ok = await confirm(
      `${dirty} file${dirty === 1 ? " has" : "s have"} changes you have not saved. Quit and lose them?`,
      { yes: "Quit without saving", no: "Go back" },
    );
    if (!ok) return;
  }
  // Quitting ends whatever is running; hours of training should not go
  // because of a stray Cmd+Q.
  if (spawnStatus() === "running") {
    const ok = await confirm("A program is still running. Quit and stop it?", {
      yes: "Quit",
      no: "Keep running",
    });
    if (!ok) return;
  }
  await getCurrentWindow().destroy();
}

export async function installCloseGuard(): Promise<() => void> {
  return getCurrentWindow().onCloseRequested(async (event) => {
    if (dirtyPaths().size === 0 && spawnStatus() !== "running") return;
    event.preventDefault();
    await requestQuit();
  });
}

/** Open whatever lands on the window: folders become the brood, files open. */
export async function openDropped(paths: readonly string[]): Promise<void> {
  for (const path of paths) {
    try {
      if (await isDirectory(path)) openBrood(path);
      else await openFile(path);
    } catch (err) {
      setLastCroak(`Could not open ${path}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

export async function installDragDrop(): Promise<() => void> {
  return getCurrentWebview().onDragDropEvent((event) => {
    const payload = event.payload;
    if (payload.type === "enter") setDropHover(true);
    else if (payload.type === "leave") setDropHover(false);
    else if (payload.type === "drop") {
      setDropHover(false);
      void openDropped(payload.paths);
    }
  });
}
