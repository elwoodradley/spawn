/**
 * "Inspect state": a few plain sentences above the variable list that say
 * what the Interactive Console is and what has run in it. The sentences are
 * built here, from what the console reports about itself and from the log
 * of runs, so they can be tested without a console.
 */
import { createSignal } from "solid-js";

import { clock, type CellStatus, type RunSummary } from "./cellState";
import { pool } from "./client";
import { nameList } from "./labels";
import type { ConsoleInfo } from "./protocol";

export interface SummaryInput {
  /** What the console says about itself; null when it is not running. */
  info: ConsoleInfo | null;
  runs: RunSummary;
  /** The file in the editor (name only), with the first line and state of each cell. */
  fileName: string | null;
  cells: ReadonlyArray<{ line: number; status: CellStatus }>;
}

export const CONSOLE_NOT_RUNNING =
  "The Interactive Console is not running. Run a cell to start it.";

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function cellsAt(lines: readonly number[]): string {
  const list = nameList(lines.map(String));
  return lines.length === 1 ? `the cell at line ${list}` : `the cells at lines ${list}`;
}

/** What the open file's cells look like next to what ran. Observations only. */
export function cellSentences(
  fileName: string,
  cells: ReadonlyArray<{ line: number; status: CellStatus }>,
): string[] {
  const linesIn = (state: CellStatus["state"]) =>
    cells.filter((c) => c.status.state === state).map((c) => c.line);
  if (cells.every((c) => c.status.state === "notRun"))
    return [`No cell of ${fileName} has run in this console.`];
  const edited = linesIn("edited");
  const early = linesIn("outOfOrder");
  const out: string[] = [];
  if (edited.length > 0) {
    out.push(
      `In ${fileName}, ${cellsAt(edited)} ${edited.length === 1 ? "has been edited since it ran" : "have been edited since they ran"}.`,
    );
  }
  if (early.length > 0) {
    out.push(
      `In ${fileName}, ${cellsAt(early)} ran before ${early.length === 1 ? "the cell above it" : "a cell above"} was last run.`,
    );
  }
  if (out.length === 0)
    out.push(
      `In ${fileName}, no cell has been edited since it ran, and none ran before a cell above it.`,
    );
  return out;
}

export function summaryLines(input: SummaryInput): string[] {
  const { info, runs } = input;
  if (!info) return [CONSOLE_NOT_RUNNING];
  const files = runs.files.map(baseName);
  const ran =
    info.execCount === 0
      ? "Nothing has run in it yet."
      : `Code has run in it ${info.execCount === 1 ? "once" : `${info.execCount} times`}${files.length > 0 ? `, from ${nameList(files)}` : ""}.`;
  return [
    `Python ${info.python} (${info.executable})`,
    `Started at ${clock(info.started * 1000)}. ${ran}`,
    `Working folder: ${info.cwd}`,
    ...(input.fileName ? cellSentences(input.fileName, input.cells) : []),
  ];
}

const [shown, setShown] = createSignal(false);
const [info, setInfo] = createSignal<ConsoleInfo | null>(null);
export { shown as consoleSummaryShown, info as consoleInfo };

/** Ask the console about itself again. */
export async function refreshConsoleInfo(): Promise<void> {
  setInfo(await pool().state());
}

export async function showConsoleSummary(): Promise<void> {
  setShown(true);
  await refreshConsoleInfo();
}

export function hideConsoleSummary(): void {
  setShown(false);
}
