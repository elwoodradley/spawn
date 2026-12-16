/**
 * The app's one log of what was sent to the Interactive Console, and the
 * wiring around it: the commands record what they send, the editor carries
 * the records through edits and reads each cell's state for its marker line,
 * and the Output tab is told when a block's code has been edited since.
 *
 * The rules live in cellState.ts; this file only holds the log and passes
 * news on. It knows nothing about the output model or the app's state: the
 * commands hand it the two things it needs (`connectTracker`), so the editor
 * can import it without pulling in the rest of the app.
 */
import { createSignal } from "solid-js";

import { parseCells, type CellRange } from "../editor/cells";
import {
  cellStates,
  consoleReset,
  emptyLog,
  execBlock,
  execDone,
  execSent,
  isEdited,
  mapPositions,
  type CellStatus,
  type ExecDoc,
  type ExecLog,
  type NewExec,
} from "./cellState";

/** Only this many of a file's newest results are re-checked on each edit. */
const BLOCKS_WATCHED = 40;

const [log, setLog] = createSignal<ExecLog>(emptyLog());
/** Reactive, for the summary in the Variables tab. */
export { log as execLog };

interface Connections {
  /** The file the editor is showing. */
  activeFile: () => string | null;
  /** Mark a block of the Output tab as produced by code that has changed. */
  markBlock: (block: number, edited: boolean) => void;
}

let connections: Connections = { activeFile: () => null, markBlock: () => undefined };

export function connectTracker(next: Connections | null): void {
  connections = next ?? { activeFile: () => null, markBlock: () => undefined };
}

/** The file the editor is showing, as the tracker was told. */
export function trackedFile(): string | null {
  return connections.activeFile();
}

const listeners = new Set<() => void>();

/** Hear about runs starting, finishing and being forgotten (not about edits). */
export function onCellStatesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function announce(next: ExecLog): void {
  setLog(next);
  for (const listener of listeners) listener();
}

/** Code is about to be sent to the console; returns its run number. */
export function trackSent(exec: NewExec): number {
  const { log: next, seq } = execSent(log(), exec);
  announce(next);
  return seq;
}

/** The Output tab began the block that shows this run's results. */
export function trackBlock(seq: number, block: number): void {
  setLog(execBlock(log(), seq, block));
}

export function trackDone(seq: number, ok: boolean, at: number = Date.now()): void {
  announce(execDone(log(), seq, ok, at));
}

/**
 * No cell's result is held any more: the console stopped or restarted, or
 * (`restarted` false) its variables were cleared while Python kept running.
 */
export function trackReset(restarted = true): void {
  announce(consoleReset(log(), restarted));
}

/**
 * The editor changed `file`. Called from inside the editor's own update, so
 * it must not ask the editor to redraw: the caller is about to.
 */
export function trackEdit(
  file: string,
  map: (pos: number, assoc: number) => number,
  doc: ExecDoc,
): void {
  if (!log().records.some((r) => r.file === file)) return;
  const next = mapPositions(log(), file, map);
  setLog(next);
  const cells = parseCells(doc);
  const shown = next.records.filter((r) => r.file === file && r.block !== null);
  for (const record of shown.slice(-BLOCKS_WATCHED)) {
    if (record.block !== null) connections.markBlock(record.block, isEdited(record, doc, cells));
  }
}

/** The state of each cell of `file`, in the order of `cells`. */
export function statesFor(
  file: string | null,
  doc: ExecDoc,
  cells: readonly CellRange[],
): CellStatus[] {
  return cellStates(log(), file, doc, cells);
}

/** Start over, for tests. */
export function resetTracker(): void {
  setLog(emptyLog());
}
