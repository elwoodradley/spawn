/**
 * Check 3, part two: classify each path the scanner found.
 *
 * Absolute paths only work on this machine (yellow). A relative read that
 * resolves from the run's working directory is fine (green); one that
 * resolves only from the other candidate folder (project root vs the
 * file's folder) is the classic "works for me, fails for the grader" bug
 * (red); one found nowhere is red for a known read and yellow when the
 * literal merely looked like a path. Writes are green unless absolute.
 *
 * A missing file is not an alarm when the program deals with it: a file it
 * writes itself, a path it asks about first (`os.path.exists`), or a read
 * inside a `try:` block.
 */
import type { CheckItem, CheckRow } from "./model";
import { plural, worstState } from "./model";
import type { PathRef } from "./pathScan";

export { scanPaths, type PathRef } from "./pathScan";

export interface PathExistence {
  /** Resolves from the working directory the run uses. */
  fromCwd: boolean;
  /** Resolves from the other candidate folder (null when there is none). */
  fromOther: boolean | null;
}

export interface PathContext {
  file: string;
  /** Display names like `puzzles/` and `hw3/`. */
  cwdLabel: string;
  otherLabel: string | null;
}

/** Where the program itself writes a path that it also reads. */
export interface PathCreation {
  /** 1-based line of the write. */
  line: number;
}

/** The write that creates `ref`'s path, when the program has one. */
export function creationOf(ref: PathRef, refs: readonly PathRef[]): PathCreation | null {
  if (ref.use === "write") return null;
  const writes = refs.filter((r) => r.use === "write" && r.path === ref.path);
  // Prefer a write above the read: that is the one that runs first.
  const write = writes.find((r) => r.line <= ref.line) ?? writes[0];
  return write ? { line: write.line } : null;
}

export function isAbsolutePath(path: string): boolean {
  return /^(\/|~|[A-Za-z]:[\\/]|\\\\)/.test(path);
}

export function classifyPath(
  ref: PathRef,
  exists: PathExistence,
  ctx: PathContext,
  created: PathCreation | null = null,
): CheckRow {
  const link = { file: ctx.file, line: ref.line };
  const via = ref.via ? ` in ${ref.via}(…)` : "";
  if (isAbsolutePath(ref.path)) {
    return {
      state: "warn",
      link,
      text: `${ref.path}${via}: absolute path, only works on this machine. Use a path relative to the project instead.`,
    };
  }
  if (ref.use === "write") {
    return { state: "pass", link, text: `${ref.path}${via}: written by the program` };
  }
  if (exists.fromCwd) {
    return { state: "pass", link, text: `${ref.path}${via}: found from ${ctx.cwdLabel}` };
  }
  if (created) {
    if (created.line <= ref.line) {
      return {
        state: "pass",
        link,
        text: `${ref.path}${via}: not there yet; the program creates it on line ${created.line}.`,
      };
    }
    return {
      state: "warn",
      link,
      text: `${ref.path}${via}: not there yet. The program creates it on line ${created.line}, further down. Fine if that line runs before this one.`,
    };
  }
  // The program copes with a missing file here, so nothing stops: worth a look at most.
  const handled = ref.guarded === true || ref.inTry === true;
  if (exists.fromOther && ctx.otherLabel) {
    return {
      state: handled ? "warn" : "fail",
      link,
      text: `${ref.path}${via}: not found from ${ctx.cwdLabel}, but it exists from ${ctx.otherLabel}. The program starts in ${ctx.cwdLabel}, so it looks for the file there. Move the file, or change where programs start in Settings › Run.`,
    };
  }
  if (ref.guarded) {
    return {
      state: "pass",
      link,
      text: `${ref.path}${via}: not there now; the program checks whether it exists first.`,
    };
  }
  const places = `${ctx.cwdLabel}${ctx.otherLabel ? ` or ${ctx.otherLabel}` : ""}`;
  if (ref.inTry) {
    return {
      state: "warn",
      link,
      text: `${ref.path}${via}: not found from ${places}; fine if the program handles a missing file.`,
    };
  }
  if (ref.use === "read") {
    return {
      state: "fail",
      link,
      text: `${ref.path}${via}: file not found from ${places}. Python will stop here with FileNotFoundError unless the file is created first.`,
    };
  }
  return {
    state: "warn",
    link,
    text: `${ref.path}${via}: not found from ${ctx.cwdLabel}. Fine if the program creates it first; otherwise check the spelling.`,
  };
}

/** One item for the whole check, with a row per path. */
export function pathsItem(rows: CheckRow[]): CheckItem {
  if (rows.length === 0) {
    return {
      id: "paths",
      state: "skip",
      title: "File paths: the program does not open any files by name",
    };
  }
  const state = worstState(rows.map((r) => r.state));
  const failed = rows.filter((r) => r.state === "fail").length;
  const warned = rows.filter((r) => r.state === "warn").length;
  const counted = plural(rows.length, "file path");
  if (state === "fail") {
    return {
      id: "paths",
      state,
      rows,
      title: `${plural(failed, "file path")} of ${rows.length} will not be found when the program runs`,
      hint: "A relative path is looked up from the folder the program starts in, not from where the file is saved.",
    };
  }
  if (state === "warn") {
    return {
      id: "paths",
      state,
      rows,
      title: `${counted} checked, ${warned} to look at`,
    };
  }
  return { id: "paths", state: "pass", rows, title: `${counted} checked, all found` };
}
