/**
 * The words that say where a block of results came from, and what a restart
 * or a clear will lose. Pure, so the wording is tested and the same sentence
 * is used by Run, the Interactive Console, menus and tooltips.
 *
 * Every block starts with one line in the same three-part form:
 * what ran · where · what that means for variables.
 */

/** Ways of running a file in a new Python process. */
export type FreshSource = "Run" | "Debug" | "Check";

/** What was sent to the Interactive Console. */
export type ConsoleScope = "cell" | "selection" | "file" | "expression";

export const FRESH_PYTHON = "fresh Python";
export const CONSOLE_REMEMBERS = "the console remembers variables";

/** One sentence each, shown as the tooltip of a label line. */
export const FRESH_PYTHON_ABOUT =
  "A new Python process. Nothing from earlier runs or from the console exists in it.";
export const CONSOLE_REMEMBERS_ABOUT =
  "Variables from every cell you have run since the console started are still there, including ones whose code you have since changed or deleted.";

/** Added to a console block's label once its code has been edited. */
export const EDITED_NOTE = "edited since this ran";
export const EDITED_ABOUT =
  "The code that produced this has been edited since it ran. What is shown here came from the earlier code.";

export const CONSOLE_STARTED = "Console started. It has no variables yet.";
export const CONSOLE_RESTARTED = "Console restarted. It has no variables.";
export const VARIABLES_CLEARED = "Variables cleared. Imported libraries are still loaded.";

/** `Run · fresh Python · train.py` */
export function freshLabel(source: FreshSource, fileName: string): string {
  return `${source} · ${FRESH_PYTHON} · ${fileName}`;
}

function lineSpan(startLine: number, endLine: number): string {
  return endLine > startLine ? `lines ${startLine} to ${endLine}` : `line ${startLine}`;
}

export interface ConsolePiece {
  scope: ConsoleScope;
  /** The file's name without its folder; null for code that is in no file. */
  fileName: string | null;
  startLine: number;
  endLine: number;
}

/** `Cell · lines 12 to 20 · the console remembers variables` */
export function consoleLabel(piece: ConsolePiece): string {
  const span = lineSpan(piece.startLine, piece.endLine);
  switch (piece.scope) {
    case "cell":
      return `Cell · ${span} · ${CONSOLE_REMEMBERS}`;
    case "selection":
      return `Selection · ${span} · ${CONSOLE_REMEMBERS}`;
    case "file":
      return `File in the console · ${piece.fileName ?? "unsaved file"} · ${CONSOLE_REMEMBERS}`;
    case "expression":
      return `Expression · ${span} · ${CONSOLE_REMEMBERS}`;
  }
}

/** The label with or without the note that its code has been edited. */
export function withEditedNote(label: string, edited: boolean): string {
  const suffix = ` · ${EDITED_NOTE}`;
  const plain = label.endsWith(suffix) ? label.slice(0, -suffix.length) : label;
  return edited ? plain + suffix : plain;
}

/** How many names a question lists before it says "and N more". */
const NAMES_SHOWN = 4;

/** `df, model, X, y and 3 more` */
export function nameList(names: readonly string[]): string {
  if (names.length <= NAMES_SHOWN) {
    if (names.length <= 1) return names.join("");
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }
  return `${names.slice(0, NAMES_SHOWN).join(", ")} and ${names.length - NAMES_SHOWN} more`;
}

export function countVariables(count: number): string {
  return count === 1 ? "1 variable" : `${count} variables`;
}

/** Asked before a restart, and only when the console holds variables. */
export function restartQuestion(names: readonly string[]): string {
  const which =
    names.length === 1
      ? `This variable will be cleared: ${nameList(names)}.`
      : `These ${names.length} variables will be cleared: ${nameList(names)}.`;
  return `Restart the console? ${which} Files on disk are not changed.`;
}

/** Asked before Clear variables, and only when there are variables to clear. */
export function clearQuestion(count: number): string {
  return `Clear ${countVariables(count)}? Imported libraries stay loaded, and settings changed inside them (random seeds, plot styles) are not reset. Restart for a completely fresh start.`;
}
