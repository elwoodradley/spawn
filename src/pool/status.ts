/** How the Interactive Console's state reads in the chrome. */
import { chordLabel } from "../app/keybindings";
import { consoleState, consoleStateText } from "./cellState";
import { poolStatus } from "./client";
import { countVariables } from "./labels";
import type { PoolStatus } from "./protocol";
import { variables } from "./variables";

const ABOUT =
  "The Interactive Console keeps Python running between cells, so data you loaded stays loaded.";

const titles = (held: number): Record<PoolStatus, string> => ({
  cold: `${ABOUT}\nIt is not running. Run a cell (the lines under a # %% line) to start it.`,
  starting: "The Interactive Console is starting.",
  idle:
    held === 0
      ? "The Interactive Console is ready and has no variables yet. Click to show the Variables tab."
      : `The Interactive Console is ready and holds ${countVariables(held)} from the code you have run in it. Click to show them.`,
  busy: `The Interactive Console is running code. Stop it with ${chordLabel("Mod-Shift-.")}`,
  croaked: "The Interactive Console stopped unexpectedly. Click to restart it.",
});

/** `Console ready, 7 variables`. `held` is how many variables the pane lists. */
export function poolLabel(
  status: PoolStatus = poolStatus(),
  held: number = variables.list.length,
): string {
  return `Console ${consoleStateText(consoleState(status, held))}`;
}

export function poolTitle(
  status: PoolStatus = poolStatus(),
  held: number = variables.list.length,
): string {
  return titles(held)[status];
}

/** The command a click on the status item should run. */
export function poolClickCommand(status: PoolStatus = poolStatus()): string {
  return status === "croaked" ? "pool.restart" : "pool.toggleVariables";
}
