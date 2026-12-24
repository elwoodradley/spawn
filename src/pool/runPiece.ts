/**
 * Sending one piece of the file in the editor to the Interactive Console:
 * a cell, a selection or the whole file.
 *
 * Pieces take turns. The console runs one thing at a time anyway; waiting
 * here means each piece's label is written when its output starts, so the
 * output of a cell never lands under the label of the next one. A piece
 * still waiting when the console stops or restarts is dropped: it was asked
 * for in a console that no longer exists.
 */
import type { EditorView } from "@codemirror/view";

import { setOutputVisible } from "../app/layout";
import { resolveWorkingDirectory } from "../app/project";
import { settings } from "../app/settings";
import { activeFilePath } from "../app/state";
import { toast } from "../app/toast";
import { cellAt, cellCode, parseCells, type CellRange, type DocLike } from "../editor/cells";
import { saveAllDirty } from "../editor/documents";
import { baseName } from "../ipc";
import { showOutputTab } from "../output/OutputPanel";
import { beginConsoleOutput, output } from "../spawn/controller";
import type { ExecScope } from "./cellState";
import { pool } from "./client";
import { trackBlock, trackDone, trackReset, trackSent } from "./execTracker";
import { consoleLabel } from "./labels";
import { refreshVariables } from "./variables";

export interface Piece {
  code: string;
  /** 1-based lines, for the label and for tracebacks. */
  startLine: number;
  endLine: number;
  scope: ExecScope;
  /** Where the piece sits in the document: for a cell, the whole cell. */
  from: number;
  to: number;
  /** A line run with nothing selected: compared later as a whole line. */
  wholeLines?: boolean;
}

/** The piece that runs a cell: its code without the marker line. */
export function pieceForCell(doc: DocLike, cell: CellRange): Piece {
  const { code, startLine } = cellCode(doc, cell);
  return { code, startLine, endLine: cell.toLine, scope: "cell", from: cell.from, to: cell.to };
}

/** The cell at `pos` as a piece, and where the next cell starts. */
export function pieceForCellAt(
  view: EditorView,
  pos: number,
): { piece: Piece; next: number | null } | null {
  const cells = parseCells(view.state.doc);
  const cell = cellAt(cells, pos);
  if (!cell) return null;
  const following = cells[cell.index + 1];
  return { piece: pieceForCell(view.state.doc, cell), next: following ? following.from : null };
}

let turns: Promise<unknown> = Promise.resolve();
/** Bumped when the console goes away; pieces queued before that are dropped. */
let consoleNumber = 0;

/**
 * The console stopped or restarted, or (`restarted` false) its variables
 * were cleared: every cell is "not run" again, and after a stop nothing
 * that was waiting for its turn is sent.
 */
export function consoleLostItsVariables(restarted = true): void {
  if (restarted) consoleNumber++;
  trackReset(restarted);
}

/** Send one piece of the active file to the Interactive Console, with output bookkeeping. */
export function runPiece(piece: Piece): Promise<boolean> {
  if (piece.code.trim().length === 0) {
    toast("Nothing to run: the cell is empty", { kind: "info" });
    return Promise.resolve(false);
  }
  const file = activeFilePath();
  const asked = consoleNumber;
  const seq = trackSent({
    file,
    scope: piece.scope,
    from: piece.from,
    to: piece.to,
    wholeLines: piece.wholeLines ?? false,
    text: piece.code,
    at: Date.now(),
    block: null,
  });
  const turn = turns.then(async () => {
    if (asked !== consoleNumber) return false;
    return send(piece, file, seq);
  });
  turns = turn.catch(() => undefined);
  return turn;
}

async function send(piece: Piece, file: string | null, seq: number): Promise<boolean> {
  let ok = false;
  try {
    if (settings().spawn.saveBeforeSpawn) await saveAllDirty();
    setOutputVisible(true);
    showOutputTab("output");
    const label = consoleLabel({
      scope: piece.scope,
      fileName: file ? baseName(file) : null,
      startLine: piece.startLine,
      endLine: piece.endLine,
    });
    beginConsoleOutput(file);
    trackBlock(seq, output.beginBlock(label, "console"));
    const result = await pool().exec({
      code: piece.code,
      file,
      startLine: piece.startLine,
      scope: piece.scope,
      cwd: file ? resolveWorkingDirectory(file) : null,
    });
    ok = result.ok;
  } finally {
    trackDone(seq, ok);
  }
  await refreshVariables();
  return ok;
}
