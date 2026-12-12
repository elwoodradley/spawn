/** How the Interactive Console's state reads in the chrome. */
import { chordLabel } from "../app/keybindings";
import { poolStatus } from "./client";
import type { PoolStatus } from "./protocol";

const LABELS: Record<PoolStatus, string> = {
  cold: "Console off",
  starting: "Console starting",
  idle: "Console ready",
  busy: "Console busy",
  croaked: "Console error",
};

const ABOUT =
  "The Interactive Console keeps Python running between cells, so data you loaded stays loaded.";

const titles = (): Record<PoolStatus, string> => ({
  cold: `${ABOUT}\nIt is not running. Run a cell (the lines under a # %% line) to start it.`,
  starting: "The Interactive Console is starting.",
  idle: "The Interactive Console is ready. Click to show its variables.",
  busy: `The Interactive Console is running code. Stop it with ${chordLabel("Mod-Shift-.")}`,
  croaked: "The Interactive Console stopped unexpectedly. Click to restart it.",
});

export function poolLabel(status: PoolStatus = poolStatus()): string {
  return LABELS[status];
}

export function poolTitle(status: PoolStatus = poolStatus()): string {
  return titles()[status];
}

/** The command a click on the status item should run. */
export function poolClickCommand(status: PoolStatus = poolStatus()): string {
  return status === "croaked" ? "pool.restart" : "pool.toggleVariables";
}
