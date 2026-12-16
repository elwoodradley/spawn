/**
 * Execution state as two small machines, both pure.
 *
 * Per cell: not run, running, ran, failed, edited, out of order. The state is
 * worked out from a log of what was sent to the Interactive Console. Each
 * record keeps the text that ran and where it sat in the file; the positions
 * are carried through later edits, so a record still belongs to its cell
 * after lines are added above it. A result is "edited" when the text there
 * now differs from the text that ran, and "out of order" when a cell above
 * has a later run number. Both are observations about the code and the order
 * of runs; neither says the result is wrong.
 *
 * For the console as a whole: off, starting, ready (empty or with N
 * variables), busy, stopped.
 */
import { cellCode, type CellRange, type DocLike } from "../editor/cells";
import type { PoolStatus } from "./protocol";

/** What the state rules read of a document; CodeMirror's `Text` fits. */
export interface ExecDoc extends DocLike {
  readonly length: number;
  sliceString(from: number, to?: number): string;
  lineAt(pos: number): { number: number; from: number; to: number; text: string };
}

/** A document from a string, for tests and for files with no editor state. */
export function execDoc(text: string): ExecDoc {
  const lines = text.split("\n");
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  const line = (n: number) => {
    const body = lines[n - 1] ?? "";
    const from = starts[n - 1] ?? 0;
    return { number: n, from, to: from + body.length, text: body };
  };
  return {
    lines: lines.length,
    length: text.length,
    line,
    sliceString: (from, to) => text.slice(from, to),
    lineAt: (pos) => {
      let n = lines.length;
      while (n > 1 && (starts[n - 1] ?? 0) > pos) n--;
      return line(n);
    },
  };
}

export type ExecScope = "cell" | "selection" | "file";

export interface ExecRecord {
  /** Run number: later runs have higher numbers. */
  seq: number;
  file: string | null;
  scope: ExecScope;
  /** Where the code sat, as document offsets carried through later edits. */
  from: number;
  to: number;
  /** A selection with nothing selected runs its whole line. */
  wholeLines: boolean;
  /** The text that ran. */
  text: string;
  status: "running" | "ok" | "failed";
  /** When it was sent, then when it finished (wall-clock ms). */
  at: number;
  /** The block of the Output tab that shows its results. */
  block: number | null;
}

export interface ExecLog {
  records: ExecRecord[];
  nextSeq: number;
  /** Runs up to this number were in a console that has since lost its variables. */
  resetAt: number;
  /** Runs up to this number were in an earlier Python process. */
  startedAt: number;
}

/** Older records are dropped past this; their blocks keep whatever note they had. */
export const MAX_RECORDS = 200;

export function emptyLog(): ExecLog {
  return { records: [], nextSeq: 1, resetAt: 0, startedAt: 0 };
}

export type NewExec = Omit<ExecRecord, "seq" | "status">;

/** Code was sent to the console. */
export function execSent(log: ExecLog, exec: NewExec): { log: ExecLog; seq: number } {
  const seq = log.nextSeq;
  const records = [...log.records, { ...exec, seq, status: "running" as const }];
  return {
    log: { ...log, records: records.slice(-MAX_RECORDS), nextSeq: seq + 1 },
    seq,
  };
}

/** The console answered `done` for a run. */
export function execDone(log: ExecLog, seq: number, ok: boolean, at: number): ExecLog {
  return {
    ...log,
    records: log.records.map((r) =>
      r.seq === seq ? { ...r, status: ok ? ("ok" as const) : ("failed" as const), at } : r,
    ),
  };
}

/** The Output tab began the block that shows a run's results. */
export function execBlock(log: ExecLog, seq: number, block: number): ExecLog {
  return { ...log, records: log.records.map((r) => (r.seq === seq ? { ...r, block } : r)) };
}

/**
 * The console stopped or restarted (`restarted`), or had its variables
 * cleared: nothing that ran before is held any more, so every cell is
 * "not run". The records stay, because their results may still be on screen.
 */
export function consoleReset(log: ExecLog, restarted = true): ExecLog {
  return {
    ...log,
    resetAt: log.nextSeq - 1,
    startedAt: restarted ? log.nextSeq - 1 : log.startedAt,
    records: log.records.map((r) =>
      r.status === "running" ? { ...r, status: "failed" as const } : r,
    ),
  };
}

/**
 * Carry one file's records through an edit. `map` is CodeMirror's
 * `changes.mapPos`: the start of a range moves past text inserted at it and
 * the end stays before, so typing next to a range does not grow it.
 */
export function mapPositions(
  log: ExecLog,
  file: string,
  map: (pos: number, assoc: number) => number,
): ExecLog {
  return {
    ...log,
    records: log.records.map((r) =>
      r.file === file ? { ...r, from: map(r.from, 1), to: map(r.to, -1) } : r,
    ),
  };
}

/** A file was saved under another name or moved. */
export function fileRenamed(log: ExecLog, from: string, to: string): ExecLog {
  return { ...log, records: log.records.map((r) => (r.file === from ? { ...r, file: to } : r)) };
}

/** Its code was deleted outright: the record belongs to no place in the file. */
function detached(record: ExecRecord): boolean {
  return record.scope !== "file" && record.text.length > 0 && record.to <= record.from;
}

function cellContaining(cells: readonly CellRange[], pos: number): CellRange | undefined {
  return cells.find((c) => pos >= c.from && pos <= c.to);
}

/** Blank lines added or removed at the end are not an edit. */
function same(a: string, b: string): boolean {
  return a.trimEnd() === b.trimEnd();
}

/** The text now standing where a record's code was; null when that place is gone. */
export function currentText(
  record: ExecRecord,
  doc: ExecDoc,
  cells: readonly CellRange[],
): string | null {
  if (record.scope === "file") return doc.sliceString(0);
  if (detached(record)) return null;
  if (record.scope === "cell") {
    const cell = cellContaining(cells, record.from);
    return cell ? cellCode(doc, cell).code : null;
  }
  if (record.wholeLines)
    return doc.sliceString(doc.lineAt(record.from).from, doc.lineAt(record.to).to);
  return doc.sliceString(record.from, record.to);
}

/** Has the code that produced this result been edited since it ran? */
export function isEdited(record: ExecRecord, doc: ExecDoc, cells: readonly CellRange[]): boolean {
  const now = currentText(record, doc, cells);
  return now === null || !same(now, record.text);
}

export type CellState = "notRun" | "running" | "ran" | "failed" | "edited" | "outOfOrder";

export interface CellStatus {
  state: CellState;
  /** When the cell's last run finished; null when it has not run. */
  at: number | null;
  /** Its run number; null when it has not run. */
  seq: number | null;
}

const NOT_RUN: CellStatus = { state: "notRun", at: null, seq: null };

/** The state of every cell of one file, in the order of `cells`. */
export function cellStates(
  log: ExecLog,
  file: string | null,
  doc: ExecDoc,
  cells: readonly CellRange[],
): CellStatus[] {
  const latest = new Map<number, ExecRecord>();
  for (const record of log.records) {
    if (record.scope !== "cell" || record.file !== file || record.seq <= log.resetAt) continue;
    if (detached(record)) continue;
    const cell = cellContaining(cells, record.from);
    if (!cell) continue;
    const known = latest.get(cell.index);
    if (!known || known.seq < record.seq) latest.set(cell.index, record);
  }
  let newestAbove = 0;
  return cells.map((cell) => {
    const record = latest.get(cell.index);
    if (!record) return NOT_RUN;
    const above = newestAbove;
    newestAbove = Math.max(newestAbove, record.seq);
    const status = (state: CellState): CellStatus => ({ state, at: record.at, seq: record.seq });
    if (record.status === "running") return status("running");
    if (!same(cellCode(doc, cell).code, record.text)) return status("edited");
    if (record.status === "failed") return status("failed");
    return status(above > record.seq ? "outOfOrder" : "ran");
  });
}

/** `14:02`, in the reader's own time zone. */
export function clock(at: number): string {
  const date = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** What the cell's marker line shows. */
export function markerText(status: CellStatus): string {
  switch (status.state) {
    case "notRun":
      return "▶ run";
    case "running":
      return "running…";
    case "ran":
      return `▶ run · ran ${clock(status.at ?? 0)}`;
    case "failed":
      return `▶ run · error ${clock(status.at ?? 0)}`;
    case "edited":
      return "▶ run · edited since it ran";
    case "outOfOrder":
      return "▶ run · ran before the cell above";
  }
}

export const RUN_CELL_HINT =
  "Run the lines from here to the next # %% line in the Interactive Console (Shift+Enter)";

/** The marker's tooltip: what was observed, then what it can mean. */
export function markerTitle(status: CellStatus): string {
  const when = clock(status.at ?? 0);
  switch (status.state) {
    case "notRun":
      return RUN_CELL_HINT;
    case "running":
      return "This cell is running in the Interactive Console, or waiting for the cell before it to finish.";
    case "ran":
      return `This cell ran at ${when} without an error. ${RUN_CELL_HINT}`;
    case "failed":
      return `This cell ran at ${when} and stopped with an error. ${RUN_CELL_HINT}`;
    case "edited":
      return `The code in this cell has changed since it last ran. The Output tab still shows what the earlier code produced. ${RUN_CELL_HINT}`;
    case "outOfOrder":
      return `This cell ran at ${when}, before the cell above was last run. Its result may depend on values the cell above has since replaced. ${RUN_CELL_HINT}`;
  }
}

/** What has run in the Python process the console is now. */
export interface RunSummary {
  /** Finished runs of any kind. */
  runs: number;
  /** The files they came from, oldest first. */
  files: string[];
}

export function runSummary(log: ExecLog): RunSummary {
  const files: string[] = [];
  let runs = 0;
  for (const record of log.records) {
    if (record.seq <= log.startedAt || record.status === "running") continue;
    runs++;
    if (record.file !== null && !files.includes(record.file)) files.push(record.file);
  }
  return { runs, files };
}

/** The console as a whole. */
export type ConsoleState =
  | { kind: "off" }
  | { kind: "starting" }
  | { kind: "ready"; variables: number }
  | { kind: "busy" }
  | { kind: "stopped" };

/** `variables` is the length of the list the Variables pane holds. */
export function consoleState(status: PoolStatus, variables: number): ConsoleState {
  switch (status) {
    case "cold":
      return { kind: "off" };
    case "starting":
      return { kind: "starting" };
    case "idle":
      return { kind: "ready", variables };
    case "busy":
      return { kind: "busy" };
    case "croaked":
      return { kind: "stopped" };
  }
}

/** The short form, after the word "Console" in the status bar. */
export function consoleStateText(state: ConsoleState): string {
  switch (state.kind) {
    case "off":
      return "off";
    case "starting":
      return "starting";
    case "ready":
      if (state.variables === 0) return "ready, empty";
      return `ready, ${state.variables} ${state.variables === 1 ? "variable" : "variables"}`;
    case "busy":
      return "busy";
    case "stopped":
      return "stopped";
  }
}
