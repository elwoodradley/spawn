/** Desktop integration IPC (see src-tauri/src/desktop.rs). */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Files and folders SPAWN was started with (`spawn main.py`, "Open with"). */
export function launchPaths(): Promise<string[]> {
  return invoke("launch_paths");
}

/** The active Omarchy palette (`colors.toml`), or null off Omarchy. */
export function omarchyColors(): Promise<string | null> {
  return invoke("omarchy_colors");
}

/** Call `run` whenever Omarchy switches theme. */
export function onOmarchyThemeChange(run: () => void): Promise<() => void> {
  return listen("omarchy-theme", () => run());
}
