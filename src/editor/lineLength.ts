/**
 * The length of the line the cursor is on, for the status bar, and the
 * optional "line length reference" it can be compared with. Pure functions:
 * the count is information only and never touches the document, the
 * diagnostics or Check.
 */
import type { EditorState } from "@codemirror/state";

/** The references Settings offers by name; anything else is "Custom". */
export const LINE_LENGTH_PRESETS = [79, 89, 99] as const;

/** The largest reference Settings accepts. */
export const MAX_LINE_LENGTH_REFERENCE = 9999;

/**
 * How many characters one physical line holds: Unicode code points, so an
 * emoji is one and so is a tab. Indentation and trailing spaces count; a line
 * ending does not (CodeMirror keeps lines without theirs, and a stray "\r"
 * or "\n" handed in with the text is left out too).
 */
export function lineCharCount(lineText: string): number {
  let end = lineText.length;
  while (end > 0) {
    const ch = lineText.charCodeAt(end - 1);
    if (ch !== 10 && ch !== 13) break;
    end -= 1;
  }
  let count = 0;
  for (let i = 0; i < end; i++) {
    const unit = lineText.charCodeAt(i);
    // A high surrogate followed by a low one is a single code point.
    if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < end) {
      const next = lineText.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i += 1;
    }
    count += 1;
  }
  return count;
}

/** The count for the line holding the primary cursor; reads only that line. */
export function cursorLineLength(state: EditorState): number {
  return lineCharCount(state.doc.lineAt(state.selection.main.head).text);
}

/** Is the line longer than the reference? Never when the reference is off. */
export function isOverLineLength(count: number, reference: number | null): boolean {
  return reference !== null && count > reference;
}

/** `83 chars`, `1 char`: what the status bar shows. */
export function lineLengthLabel(count: number): string {
  return `${count} ${count === 1 ? "char" : "chars"}`;
}

/**
 * The sentence for the tooltip and for screen readers. The reference is
 * mentioned only when one is set.
 */
export function lineLengthSummary(count: number, reference: number | null): string {
  const counted = `${count} ${count === 1 ? "character" : "characters"} on this line.`;
  return reference === null ? counted : `${counted} Reference: ${reference}.`;
}

/** Which choice the Settings list shows for a stored reference. */
export type LineLengthChoice = "off" | "79" | "89" | "99" | "custom";

export function lineLengthChoice(reference: number | null): LineLengthChoice {
  if (reference === null) return "off";
  return (LINE_LENGTH_PRESETS as readonly number[]).includes(reference)
    ? (String(reference) as LineLengthChoice)
    : "custom";
}

/** What someone typed in the Custom box, as a reference; null if not usable. */
export function parseLineLengthReference(raw: string): number | null {
  if (!/^\s*\d+\s*$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return n >= 1 && n <= MAX_LINE_LENGTH_REFERENCE ? n : null;
}
