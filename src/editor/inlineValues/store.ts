/**
 * Inline values per file. Kept outside CodeMirror state so switching tabs
 * keeps them and the console's restart can drop them all at once; the editor
 * extension reads `inlineEntries(path)` when it rebuilds decorations.
 *
 * A label is what the Interactive Console holds for a name NOW. It is not a
 * trace of what each line assigned, so it must not look like one: showing
 * `→ 45` beside `total = 0` because a later line made it 45 teaches the
 * wrong thing. Each name is therefore shown at most once, on the line that
 * can honestly stand for its current value:
 *
 * - the run that most recently assigned the name owns it, so an older line
 *   (earlier in this file, in another cell or in another file) stops
 *   showing it;
 * - within that run, the last line that assigns it wins, and only if that
 *   line certainly ran last: a line inside a loop or branch competing with
 *   another assignment is ambiguous, and nothing is shown;
 * - a `for` target is never labelled (it is assigned once per pass);
 * - a line inside a branch or loop claims a name only when the run visibly
 *   created or changed it, since the branch may have been skipped;
 * - a run that failed labels nothing it touched: nobody knows how far it got.
 *
 * The Variables pane is the full, plain list and is not affected by this.
 */
import { createSignal } from "solid-js";

import type { VariableInfo } from "../../pool/protocol";
import type { AssignmentScope } from "./assignments";
import { holdsNowNote, inlineLabel, lineLabel, lineTitle } from "./format";

export interface InlineEntry {
  /** 1-based line in the file. */
  line: number;
  /** The names this line shows (it may assign more). */
  names: string[];
  /** The line's text when it ran; the value hides once the line differs. */
  text: string;
  label: string;
  title: string;
}

export interface FreshAssignment {
  line: number;
  names: string[];
  text: string;
  /** Where the assignment sits; a plain top-level statement when left out. */
  scope?: AssignmentScope;
}

export interface LineRange {
  from: number;
  to: number;
}

export interface ExecOptions {
  /** False when the run ended with an error. Default true. */
  ok?: boolean;
  /**
   * The file's lines now. Lines recorded by earlier runs that no longer
   * match (edited, or moved by an insertion above) are forgotten.
   */
  docLines?: readonly string[];
}

/** One assignment line as a run left it. */
interface Recorded {
  line: number;
  names: string[];
  text: string;
  scope: AssignmentScope;
  /** Which run recorded it. */
  run: number;
}

interface Claim {
  path: string;
  run: number;
}

/** Enough of a variable to tell whether a run changed it. */
function signature(v: VariableInfo): string {
  return [v.type, v.summary, v.shape?.join("x") ?? "", v.dtype ?? "", v.device ?? ""].join("\n");
}

function inRange(line: number, range: LineRange): boolean {
  return line >= range.from && line <= range.to;
}

/** A store of its own: the app has one; tests make as many as they like. */
export function createInlineStore() {
  const files = new Map<string, Recorded[]>();
  /** The run that most recently assigned each name. */
  const claims = new Map<string, Claim>();
  /** The console's variables after the previous run, to see what changed. */
  let previous = new Map<string, string>();
  let visible = new Map<string, InlineEntry[]>();
  let runs = 0;

  /** The line that may show `name`, among the lines of the run that owns it. */
  function winner(path: string, lines: readonly Recorded[], name: string): Recorded | null {
    const claim = claims.get(name);
    if (!claim || claim.path !== path) return null;
    const group = lines.filter((r) => r.run === claim.run && r.names.includes(name));
    const last = group[group.length - 1];
    if (!last || last.scope === "loop") return null;
    if (group.length > 1 && last.scope !== "top") return null;
    return last;
  }

  function entriesFor(
    path: string,
    lines: readonly Recorded[],
    byName: ReadonlyMap<string, VariableInfo>,
  ): InlineEntry[] {
    const winners = new Map<string, Recorded | null>();
    const out: InlineEntry[] = [];
    for (const record of lines) {
      const shown = record.names.filter((name) => {
        if (!byName.has(name)) return false;
        if (!winners.has(name)) winners.set(name, winner(path, lines, name));
        return winners.get(name) === record;
      });
      if (shown.length === 0) continue;
      const label =
        shown.length === record.names.length
          ? lineLabel(shown, byName)
          : shown
              .map((name) => {
                const v = byName.get(name);
                return v ? `${name}: ${inlineLabel(v)}` : "";
              })
              .join("  ");
      out.push({
        line: record.line,
        names: shown,
        text: record.text,
        label,
        title: `${holdsNowNote(shown)}\n${lineTitle(shown, byName)}`,
      });
    }
    return out;
  }

  function refresh(variables: readonly VariableInfo[]): void {
    const byName = new Map(variables.map((v) => [v.name, v]));
    visible = new Map();
    for (const [path, lines] of files) {
      const entries = entriesFor(path, lines, byName);
      if (entries.length > 0) visible.set(path, entries);
    }
    previous = new Map(variables.map((v) => [v.name, signature(v)]));
  }

  return {
    entries(path: string): readonly InlineEntry[] {
      return visible.get(path) ?? [];
    },

    /**
     * Record what a finished run assigned in `path`, then relabel every
     * file from the console's variables (the namespace is shared).
     */
    record(
      path: string,
      executed: LineRange,
      fresh: readonly FreshAssignment[],
      variables: readonly VariableInfo[],
      options: ExecOptions = {},
    ): void {
      const { ok = true, docLines } = options;
      runs += 1;
      const run = runs;
      const existing = files.get(path) ?? [];
      const current = (r: Recorded) => docLines === undefined || docLines[r.line - 1] === r.text;
      const replaced = existing.filter((r) => inRange(r.line, executed));
      const next = existing.filter((r) => !inRange(r.line, executed) && current(r));

      if (ok) {
        const now = new Map(variables.map((v) => [v.name, signature(v)]));
        const certain = new Set<string>();
        const assigned = new Set<string>();
        for (const line of fresh) {
          for (const name of line.names) {
            assigned.add(name);
            if ((line.scope ?? "top") === "top") certain.add(name);
          }
        }
        const claimed = new Set<string>();
        for (const name of assigned) {
          const value = now.get(name);
          if (value === undefined) continue;
          // A plain statement certainly ran. A line in a branch or loop may
          // not have: believe it only when the name is new or different.
          if (certain.has(name) || previous.get(name) !== value) claimed.add(name);
        }
        for (const name of claimed) claims.set(name, { path, run });
        for (const line of fresh) {
          if (line.names.some((name) => claimed.has(name))) {
            next.push({
              line: line.line,
              names: line.names,
              text: line.text,
              scope: line.scope ?? "top",
              run,
            });
            continue;
          }
          // Nothing new was seen for this line. If the same line stood here
          // before, what it showed is still what the name holds.
          const before = replaced.find((r) => r.line === line.line && r.text === line.text);
          if (before) next.push(before);
        }
      } else {
        // Some of these assignments happened and some did not. Their names
        // are labelled nowhere until a run that finishes.
        for (const line of fresh) for (const name of line.names) claims.delete(name);
      }

      next.sort((a, b) => a.line - b.line);
      if (next.length > 0) files.set(path, next);
      else files.delete(path);
      refresh(variables);
    },

    /** A run that belongs to no open file still changes what names hold. */
    note(variables: readonly VariableInfo[]): void {
      refresh(variables);
    },

    /** Forget one file's values, or everything (the console restarted). */
    clear(path?: string): void {
      if (path === undefined) {
        files.clear();
        claims.clear();
        previous = new Map();
        visible = new Map();
        return;
      }
      files.delete(path);
      visible.delete(path);
    },
  };
}

export type InlineStore = ReturnType<typeof createInlineStore>;

const store = createInlineStore();
const [generation, setGeneration] = createSignal(0);
/** Bumps whenever any file's values change. */
export { generation as inlineGeneration };

export function inlineEntries(path: string): readonly InlineEntry[] {
  return store.entries(path);
}

/** Record what a finished run assigned in `path`. */
export function recordExec(
  path: string,
  executed: LineRange,
  fresh: readonly FreshAssignment[],
  variables: readonly VariableInfo[],
  options: ExecOptions = {},
): void {
  store.record(path, executed, fresh, variables, options);
  setGeneration((g) => g + 1);
}

/** A run outside any open file finished: relabel from the new variables. */
export function noteVariables(variables: readonly VariableInfo[]): void {
  store.note(variables);
  setGeneration((g) => g + 1);
}

/** Forget one file's values, or every file's (the console restarted). */
export function clearInlineValues(path?: string): void {
  store.clear(path);
  setGeneration((g) => g + 1);
}
