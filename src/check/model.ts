/**
 * The pre-submit checklist's data model. Every check ends as one `CheckItem`
 * with a traffic-light state, a one-line title a first-course student can
 * read without searching, optional sub-rows (one per file path, say), a
 * jump target into the project and a raw-output block behind a toggle.
 */

export type CheckState = "running" | "pass" | "fail" | "warn" | "skip";

export type CheckId = "python" | "paths" | "fresh" | "tests";

export interface CheckLink {
  file: string;
  /** 1-based. */
  line: number;
}

export interface CheckRow {
  state: Exclude<CheckState, "running">;
  text: string;
  link?: CheckLink;
}

export interface CheckItem {
  id: CheckId;
  state: CheckState;
  title: string;
  /** A second, plain-language line: what to do about it. */
  hint?: string;
  /** Short rows shown under the title (one per path, for example). */
  rows?: CheckRow[];
  /** Raw program output, shown in an expandable block. */
  detail?: string;
  /** "Jump to the line" target. */
  link?: CheckLink;
  /** A button that runs a command, e.g. Select Python Interpreter. */
  action?: { label: string; command: string };
}

export const CHECK_TITLES: Record<CheckId, string> = {
  python: "Python version",
  paths: "File paths",
  fresh: "Runs from a fresh start",
  tests: "Tests",
};

/** The worst state in a list: fail beats warn beats pass; skips do not count. */
export function worstState(states: readonly CheckRow["state"][]): CheckRow["state"] {
  if (states.includes("fail")) return "fail";
  if (states.includes("warn")) return "warn";
  if (states.includes("pass")) return "pass";
  return "skip";
}

/** "3 of 4 checks passed", or what is still going on. */
export function summarize(items: readonly CheckItem[], running: boolean): string {
  if (items.length === 0) return running ? "Checking…" : "";
  const counted = items.filter((i) => i.state !== "skip" && i.state !== "running");
  const passed = counted.filter((i) => i.state === "pass").length;
  const failed = counted.filter((i) => i.state === "fail").length;
  const warned = counted.filter((i) => i.state === "warn").length;
  if (running) return `Checking… ${passed} passed so far`;
  if (counted.length === 0) return "Nothing to check";
  const parts = [`${passed} of ${counted.length} checks passed`];
  if (failed > 0) parts.push(`${failed} failed`);
  if (warned > 0) parts.push(`${warned} to look at`);
  return parts.join(" · ");
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** What a check actually ran: the facts behind every row in the panel. */
export interface CheckContext {
  /** Full path of the checked file. */
  file: string;
  /** Interpreter path, or null when none was selected. */
  python: string | null;
  pythonVersion: string | null;
  /** The folder the file ran in, as the status bar words it (`hw/`). */
  cwdLabel: string;
  /** Where the tests ran when that is a different folder, else null. */
  testsLabel: string | null;
  /** True when unsaved changes were left out: the last saved version ran. */
  savedOnly: boolean;
}

/**
 * One plain sentence on what was verified: which file (as saved on disk),
 * which Python, and in which folder. Facts only, so a student can compare
 * them with what the course asks for.
 */
export function describeVerified(context: CheckContext): string {
  const name = context.file.split(/[\\/]/).pop() ?? context.file;
  if (!context.python) {
    return `No Python Interpreter was selected, so ${name} was not run. Only the saved file's text was checked.`;
  }
  const version = context.pythonVersion ? `Python ${context.pythonVersion}` : "Python";
  const what = context.savedOnly ? `the last saved version of ${name}` : `${name} as saved on disk`;
  const tests = context.testsLabel ? ` Tests ran in ${context.testsLabel}.` : "";
  return `Ran ${what} with ${version} (${context.python}) in ${context.cwdLabel}.${tests}`;
}

/** What a passing check does and does not show. One sentence, shown with every result. */
export const CHECK_LIMITS =
  "A passing check shows the file runs from a fresh start and its tests pass on this computer; it does not show the program is correct for other inputs.";
