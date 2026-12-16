/**
 * Commands about what the Interactive Console holds: restart it (alone, or
 * followed by the file's cells from the top), clear its variables, and
 * describe its state. Each one that loses something asks first, in words
 * that name what will go, and only when there is something to lose.
 */
import type { EditorView } from "@codemirror/view";

import type { Command } from "../app/commands";
import { setSidebarTab, setSidebarVisible } from "../app/layout";
import { activeFilePath } from "../app/state";
import { toast } from "../app/toast";
import { cellAt, parseCells } from "../editor/cells";
import { activeView } from "../editor/view";
import { confirm } from "../ipc";
import { output } from "../spawn/controller";
import { pool, poolStatus } from "./client";
import { showConsoleSummary } from "./inspectState";
import { clearQuestion, restartQuestion, VARIABLES_CLEARED } from "./labels";
import { consoleLostItsVariables, pieceForCell, runPiece } from "./runPiece";
import { refreshVariables, variables } from "./variables";

const KEEP = "Keep variables";

/** True when the restart may go ahead: nothing to lose, or the student said yes. */
async function mayRestart(yes: string): Promise<boolean> {
  const names = variables.list.map((v) => v.name);
  if (names.length === 0) return true;
  return confirm(restartQuestion(names), { yes, no: KEEP });
}

async function restartConsole(): Promise<void> {
  if (!(await mayRestart("Restart"))) return;
  await pool().restart();
  await refreshVariables();
}

/**
 * Run the cells of the file in the editor from the top through cell
 * `lastIndex`, each as its own run, stopping at the first that fails so the
 * cells after it stay "not run". Cells are looked up again before each run,
 * because the file can be edited while earlier cells are running.
 */
export async function runCellsThrough(view: EditorView, lastIndex: number): Promise<void> {
  const file = activeFilePath();
  for (let index = 0; index <= lastIndex; index++) {
    if (activeView() !== view || activeFilePath() !== file) return;
    const cell = parseCells(view.state.doc)[index];
    if (!cell) return;
    const piece = pieceForCell(view.state.doc, cell);
    if (piece.code.trim().length === 0) continue;
    if (await runPiece(piece)) continue;
    if (index < lastIndex) {
      const where =
        piece.endLine > piece.startLine
          ? `lines ${piece.startLine} to ${piece.endLine}`
          : `line ${piece.startLine}`;
      output.system(
        `The cell at ${where} did not finish, so the cells below it were not run.`,
        "warn",
      );
    }
    return;
  }
}

/** Restart, then run every cell (`through` null) or the cells down to that one. */
export async function restartAndRun(through: number | null): Promise<void> {
  const view = activeView();
  if (!view) return;
  if (!(await mayRestart("Restart and run"))) return;
  await pool().restart();
  await refreshVariables();
  // The restart can fail (no interpreter, a broken one); it has said why.
  if (poolStatus() !== "idle") return;
  const last = through ?? parseCells(view.state.doc).length - 1;
  await runCellsThrough(view, last);
}

async function restartAndRunThroughCursor(): Promise<void> {
  const view = activeView();
  if (!view) return;
  const here = cellAt(parseCells(view.state.doc), view.state.selection.main.head);
  if (here) await restartAndRun(here.index);
}

async function clearConsoleVariables(): Promise<void> {
  const count = variables.list.length;
  if (count > 0 && !(await confirm(clearQuestion(count), { yes: "Clear variables", no: KEEP })))
    return;
  if (!(await pool().clearVariables())) {
    toast("The Interactive Console did not answer, so nothing was cleared.", { kind: "croak" });
    return;
  }
  consoleLostItsVariables(false);
  output.system(VARIABLES_CLEARED);
  await refreshVariables();
}

async function inspectState(): Promise<void> {
  setSidebarVisible(true);
  setSidebarTab("pool");
  await showConsoleSummary();
}

export function stateCommands(hasEditor: () => boolean): Command[] {
  return [
    {
      id: "pool.restartRunAll",
      title: "Restart and Run All",
      enabled: hasEditor,
      run: () => restartAndRun(null),
    },
    {
      id: "pool.restartRunThrough",
      title: "Restart and Run Through This Cell",
      enabled: hasEditor,
      run: restartAndRunThroughCursor,
    },
    { id: "pool.restart", title: "Restart Interactive Console", run: restartConsole },
    {
      id: "pool.clearVariables",
      title: "Clear Variables",
      enabled: () => poolStatus() === "idle",
      run: clearConsoleVariables,
    },
    { id: "pool.inspectState", title: "Inspect Interactive Console State", run: inspectState },
  ];
}
