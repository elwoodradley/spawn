/**
 * Open documents: one CodeMirror EditorState per path, dirty tracking, save.
 *
 * CONTRACT (other modules import these; keep the signatures):
 * - `saveAllDirty()` writes every dirty document; the spawn controller calls
 *   it before running so the file on disk is what the user sees.
 * - `isDirty(path)` for tab decorations.
 * - `cursorPosition()` for the status bar: 1-based line and column, and the
 *   length of that line.
 */
import type { EditorState, StateEffect, Text, TransactionSpec } from "@codemirror/state";
import type { ViewUpdate } from "@codemirror/view";
import { createSignal } from "solid-js";

import { settings } from "../app/settings";
import { croakToast } from "../app/toast";
import { baseName, fileInfo, readBytes, writeText } from "../ipc";
import { currentTheme } from "../theme/store";
import { AutosaveTimers } from "./autosave";
import { createDocumentState } from "./createEditor";
import { lineCharCount } from "./lineLength";
import { decodeText, encodeText, MAX_EDITABLE_BYTES, type TextFormat } from "./textFormat";
import { activeView } from "./view";

export interface CursorPosition {
  line: number;
  col: number;
  /** Characters on the cursor's line: code points, without the line ending. */
  lineLength: number;
}

/** Where the primary cursor is; reads only the line it is on. */
export function cursorPositionOf(state: EditorState): CursorPosition {
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  return { line: line.number, col: head - line.from + 1, lineLength: lineCharCount(line.text) };
}

export interface DocEntry {
  /** Always the latest state; the update listener keeps it fresh. */
  state: EditorState;
  savedText: string;
  /** Line ending and BOM the file had on disk; restored on save. */
  format: TextFormat;
  /** Disk modification time when last read or written; null forces a re-read. */
  modified: number | null;
  /** Disk text already reported as conflicting with unsaved edits. */
  conflict: string | null;
  /**
   * Where the view was scrolled when this document was last shown, as the
   * effect `EditorView.scrollSnapshot()` returns. Dispatched after the state
   * is swapped back in, so a tab reopens exactly where it was left.
   */
  scroll: StateEffect<unknown> | null;
}

export interface RevealRequest {
  path: string;
  line: number;
  nonce: number;
}

const docs = new Map<string, DocEntry>();
/**
 * The path each document's update listener reports to. A rename re-points
 * it; a listener that kept its original path would stop tracking edits.
 */
const listenerPaths = new Map<string, { path: string }>();
/** Paths being written now; the watcher's echo of our own save is not news. */
const saving = new Set<string>();

const [cursorPosition, setCursorPosition] = createSignal<CursorPosition | null>(null, {
  equals: (a, b) =>
    a === b ||
    (a !== null &&
      b !== null &&
      a.line === b.line &&
      a.col === b.col &&
      a.lineLength === b.lineLength),
});
const [dirtyPaths, setDirtyPaths] = createSignal<ReadonlySet<string>>(new Set());
const [revealRequest, setRevealRequest] = createSignal<RevealRequest | null>(null);
export { cursorPosition, setCursorPosition, dirtyPaths, revealRequest };

/**
 * Save without anyone waiting on the result (autosave). A failure must still
 * be seen: someone who turned autosave on believes the file is saved.
 */
export function saveQuietly(path: string): Promise<void> {
  return saveDocument(path).catch((err: unknown) => {
    const why = err instanceof Error ? err.message : String(err);
    croakToast(
      `Could not save ${baseName(path)} automatically. Your changes are still here in SPAWN. Details: ${why}`,
    );
  });
}

/** `saveQuietly` for every file with unsaved changes. */
export async function saveAllQuietly(): Promise<void> {
  await Promise.all([...dirtyPaths()].map(saveQuietly));
}

const autosave = new AutosaveTimers((path) => void saveQuietly(path));

function setDirty(path: string, dirty: boolean): void {
  const current = dirtyPaths();
  if (current.has(path) === dirty) return;
  const next = new Set(current);
  if (dirty) next.add(path);
  else next.delete(path);
  setDirtyPaths(next);
}

function listenerFor(ref: { path: string }): (update: ViewUpdate) => void {
  return (update) => {
    const path = ref.path;
    const entry = docs.get(path);
    if (!entry) return;
    entry.state = update.state;
    if (update.docChanged) {
      const dirty = update.state.doc.toString() !== entry.savedText;
      setDirty(path, dirty);
      const prefs = settings().editor;
      if (dirty && prefs.autosave === "afterDelay") autosave.schedule(path, prefs.autosaveDelayMs);
    }
    if (update.selectionSet || update.docChanged || update.focusChanged) {
      setCursorPosition(cursorPositionOf(update.state));
    }
  };
}

/** Load a file into the registry (no-op if already open). */
export async function openDocument(path: string): Promise<DocEntry> {
  const existing = docs.get(path);
  if (existing) return existing;
  const info = await fileInfo(path);
  if (info.size > MAX_EDITABLE_BYTES) {
    throw new Error("the file is too large to edit here");
  }
  const { text, format } = decodeText(await readBytes(path));
  const ref = { path };
  const entry: DocEntry = {
    state: createDocumentState(text, currentTheme().appearance, listenerFor(ref), path),
    savedText: text,
    format,
    modified: info.modified,
    conflict: null,
    scroll: null,
  };
  docs.set(path, entry);
  listenerPaths.set(path, ref);
  return entry;
}

export function getDocument(path: string): DocEntry | undefined {
  return docs.get(path);
}

export function documentText(path: string): string | null {
  return docs.get(path)?.state.doc.toString() ?? null;
}

/** Move a registry entry to a new path after a rename on disk. */
export function renameDocument(from: string, to: string): void {
  const entry = docs.get(from);
  if (!entry) return;
  autosave.cancel(from);
  docs.delete(from);
  docs.set(to, entry);
  const ref = listenerPaths.get(from);
  listenerPaths.delete(from);
  if (ref) {
    ref.path = to;
    listenerPaths.set(to, ref);
  }
  const dirty = dirtyPaths().has(from);
  setDirty(from, false);
  setDirty(to, dirty);
}

export function closeDocument(path: string): void {
  autosave.cancel(path);
  docs.delete(path);
  listenerPaths.delete(path);
  setDirty(path, false);
}

/** Apply a change to a document, through the view if it is showing. */
function transact(entry: DocEntry, spec: TransactionSpec): void {
  const view = activeView();
  if (view && view.state === entry.state) view.dispatch(spec);
  else entry.state = entry.state.update(spec).state;
}

/** Save-time clean-ups from settings, applied as a real edit so undo works. */
function applySaveTransforms(entry: DocEntry): void {
  const changes = saveTransformChanges(entry.state.doc, settings().editor);
  if (changes.length > 0) transact(entry, { changes });
}

/**
 * The save-time clean-ups as the smallest edits that make them. Replacing the
 * whole document would do the same to the text but throws the cursor to the
 * top of the file (and unfolds everything) on every Save and every Run.
 */
export function saveTransformChanges(
  doc: Text,
  prefs: { trimTrailingWhitespace: boolean; insertFinalNewline: boolean },
): { from: number; to?: number; insert?: string }[] {
  const changes: { from: number; to?: number; insert?: string }[] = [];
  if (prefs.trimTrailingWhitespace) {
    for (let n = 1; n <= doc.lines; n++) {
      const line = doc.line(n);
      const blanks = /[ \t]+$/.exec(line.text);
      if (blanks) changes.push({ from: line.to - blanks[0].length, to: line.to });
    }
  }
  if (prefs.insertFinalNewline && doc.length > 0 && doc.line(doc.lines).length > 0) {
    changes.push({ from: doc.length, insert: "\n" });
  }
  return changes;
}

/** Replace only the part of the text that differs, so the cursor stays put. */
export function minimalReplace(
  current: string,
  next: string,
): { from: number; to: number; insert: string } {
  let start = 0;
  const shortest = Math.min(current.length, next.length);
  while (start < shortest && current.charCodeAt(start) === next.charCodeAt(start)) start++;
  let endCurrent = current.length;
  let endNext = next.length;
  while (
    endCurrent > start &&
    endNext > start &&
    current.charCodeAt(endCurrent - 1) === next.charCodeAt(endNext - 1)
  ) {
    endCurrent--;
    endNext--;
  }
  return { from: start, to: endCurrent, insert: next.slice(start, endNext) };
}

export async function saveDocument(path: string): Promise<void> {
  const entry = docs.get(path);
  if (!entry) return;
  autosave.cancel(path);
  applySaveTransforms(entry);
  const text = entry.state.doc.toString();
  saving.add(path);
  try {
    await writeText(path, encodeText(text, entry.format));
  } finally {
    saving.delete(path);
  }
  entry.savedText = text;
  entry.modified = null;
  entry.conflict = null;
  // Typing while the write was in flight (autosave) leaves the tab unsaved.
  setDirty(path, entry.state.doc.toString() !== text);
}

export async function saveAllDirty(): Promise<void> {
  await Promise.all([...dirtyPaths()].map(saveDocument));
}

export type DiskSync = "same" | "reloaded" | "conflict";

/**
 * Pick up a change made outside SPAWN (another editor, a git checkout, a
 * script). A document without unsaved edits is reloaded in place, as an
 * undoable edit; one with unsaved edits is left alone and reported once, so
 * nothing typed here is lost. A file that vanished or became unreadable is
 * left alone too: saving writes it back.
 */
export async function syncFromDisk(path: string): Promise<DiskSync> {
  const entry = docs.get(path);
  if (!entry || saving.has(path)) return "same";
  let decoded: ReturnType<typeof decodeText>;
  let modified: number | null;
  try {
    modified = (await fileInfo(path)).modified;
    if (modified !== null && modified === entry.modified) return "same";
    decoded = decodeText(await readBytes(path));
  } catch {
    return "same";
  }
  // The document may have been closed, saved or renamed while reading.
  if (docs.get(path) !== entry || saving.has(path)) return "same";
  entry.modified = modified;
  if (decoded.text === entry.savedText) return "same";
  if (isDirty(path)) {
    if (entry.conflict === decoded.text) return "same";
    entry.conflict = decoded.text;
    return "conflict";
  }
  const current = entry.state.doc.toString();
  entry.savedText = decoded.text;
  entry.format = decoded.format;
  entry.conflict = null;
  if (current !== decoded.text) {
    transact(entry, { changes: minimalReplace(current, decoded.text) });
  }
  return "reloaded";
}

/** Check every open document against the disk; warn about conflicts. */
export async function syncAllFromDisk(): Promise<void> {
  for (const path of [...docs.keys()]) {
    if ((await syncFromDisk(path)) === "conflict") {
      croakToast(
        `${baseName(path)} changed on disk, but has unsaved changes here. Saving will replace the version on disk.`,
      );
    }
  }
}

export function isDirty(path: string): boolean {
  return dirtyPaths().has(path);
}

/** Ask the editor to put the cursor on a 1-based line and scroll to it. */
export function reveal(path: string, line: number): void {
  setRevealRequest({ path, line, nonce: Date.now() });
}
