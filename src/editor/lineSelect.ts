/**
 * Whole-line and whole-block selections, as pure functions of the document
 * and the editor state. The line-number gutter and the Select line / Select
 * Python block commands both build their selections here, so a click, a drag
 * and a key press agree on what "the line" and "the block" are.
 *
 * Nothing here runs code or changes text: these only compute ranges.
 */
import { ensureSyntaxTree, foldedRanges, language } from "@codemirror/language";
import {
  EditorSelection,
  type EditorState,
  type SelectionRange,
  type Text,
} from "@codemirror/state";

/** 1-based line numbers, both included. */
export interface LineSpan {
  first: number;
  last: number;
}

type SyntaxNode = ReturnType<NonNullable<ReturnType<typeof ensureSyntaxTree>>["resolveInner"]>;

/** How long a block selection may wait for the parser before giving up. */
const PARSE_BUDGET_MS = 100;

function clampLine(doc: Text, line: number): number {
  return Math.max(1, Math.min(doc.lines, Math.trunc(line)));
}

/**
 * The text range of whole lines `fromLine` to `toLine` (1-based, in either
 * order, clamped to the document). Each line's newline is included when it
 * has one; the last line of the document ends where the document ends.
 */
export function lineRange(
  doc: Text,
  fromLine: number,
  toLine: number,
): { from: number; to: number } {
  const first = clampLine(doc, Math.min(fromLine, toLine));
  const last = clampLine(doc, Math.max(fromLine, toLine));
  const end = doc.line(last);
  return { from: doc.line(first).from, to: last < doc.lines ? end.to + 1 : end.to };
}

/**
 * A selection of whole lines from the `anchor` lines to the `head` lines.
 * The anchor's lines always stay selected; when the head is above them the
 * selection runs backwards, so extending it further keeps working.
 */
export function lineSelection(
  doc: Text,
  anchor: LineSpan,
  head: LineSpan = anchor,
): SelectionRange {
  const { from, to } = lineRange(
    doc,
    Math.min(anchor.first, head.first),
    Math.max(anchor.last, head.last),
  );
  return head.first < anchor.first
    ? EditorSelection.range(to, from)
    : EditorSelection.range(from, to);
}

/**
 * The lines a selection range covers. A range that ends at the very start of
 * a line (as a whole-line selection does) does not cover that line.
 */
export function selectedLineSpan(state: EditorState, range: SelectionRange): LineSpan {
  const doc = state.doc;
  const first = doc.lineAt(range.from).number;
  let last = doc.lineAt(range.to).number;
  if (!range.empty && last > first && range.to === doc.line(last).from) last -= 1;
  return { first, last };
}

/**
 * The line a Shift-click extends from: the line the selection was started
 * on. For a backwards whole-line selection that is the line before the
 * anchor, which sits at the start of the following line.
 */
export function anchorLineSpan(state: EditorState): LineSpan {
  const { anchor, head } = state.selection.main;
  const line = state.doc.lineAt(anchor);
  const number = anchor > head && anchor === line.from ? line.number - 1 : line.number;
  return { first: number, last: number };
}

/**
 * Grow a span over folded code: a folded header stands for the lines hidden
 * under it, so selecting it selects them too. Copying or indenting a folded
 * function then acts on the whole function, not on a header torn from its
 * body.
 */
export function withFolds(state: EditorState, span: LineSpan): LineSpan {
  const doc = state.doc;
  const folded = foldedRanges(state);
  const first = clampLine(doc, span.first);
  let last = clampLine(doc, span.last);
  for (;;) {
    const end = doc.line(last).to;
    let reach = end;
    folded.between(doc.line(first).from, end, (_from, to) => {
      if (to > reach) reach = to;
    });
    if (reach === end) return { first, last };
    last = doc.lineAt(reach).number;
  }
}

/** Compound statements whose node names do not end in "Statement". */
const DEFINITIONS = new Set(["FunctionDefinition", "ClassDefinition", "TypeDefinition"]);

function isStatement(name: string): boolean {
  return name.endsWith("Statement") || DEFINITIONS.has(name);
}

/** The lines a node's own text occupies (trailing blank lines left out). */
function nodeSpan(doc: Text, node: SyntaxNode): LineSpan {
  const text = doc.sliceString(node.from, node.to);
  return {
    first: doc.lineAt(node.from).number,
    last: doc.lineAt(node.from + text.trimEnd().length).number,
  };
}

function hasError(tree: NonNullable<ReturnType<typeof ensureSyntaxTree>>, node: SyntaxNode) {
  let found = false;
  tree.iterate({
    from: node.from,
    to: node.to,
    enter: (inner) => {
      if (inner.type.isError && inner.from >= node.from && inner.to <= node.to) found = true;
      return !found;
    },
  });
  return found;
}

/**
 * The lines of the smallest multi-line Python statement around the line
 * holding `pos`: the whole function (with its decorators) from its header,
 * the inner loop from the loop's header, the whole `if` from an `elif` or
 * `else`, the whole statement from inside a call that spans lines. A
 * one-line statement inside a block gives the block.
 *
 * When the code there does not parse cleanly, or nothing multi-line encloses
 * the line, the answer is the line itself: a wrong guess about half-typed
 * code would select (and then cut or indent) something the student did not
 * mean.
 */
export function blockSpanAt(state: EditorState, pos: number): LineSpan {
  const doc = state.doc;
  const line = doc.lineAt(Math.max(0, Math.min(doc.length, pos)));
  const own: LineSpan = { first: line.number, last: line.number };
  if (state.facet(language)?.name !== "python") return own;
  const tree = ensureSyntaxTree(state, doc.length, PARSE_BUDGET_MS);
  if (!tree) return own;
  const indent = line.text.length - line.text.trimStart().length;
  let node: SyntaxNode | null = tree.resolveInner(line.from + indent, 1);
  for (; node; node = node.parent) {
    if (node.type.isError) return own;
    if (!isStatement(node.name)) continue;
    // A decorated function is one statement: the decorators come with it.
    const target = node.parent?.name === "DecoratedStatement" ? node.parent : node;
    const span = nodeSpan(doc, target);
    if (span.first === span.last) continue;
    if (line.number < span.first || line.number > span.last) continue;
    return hasError(tree, target) ? own : span;
  }
  return own;
}

/** `blockSpanAt` as a text range of whole lines. */
export function blockRangeAt(state: EditorState, pos: number): { from: number; to: number } {
  const span = blockSpanAt(state, pos);
  return lineRange(state.doc, span.first, span.last);
}

/** Block selection only reads Python; other files fall back to the line. */
export function isPythonPath(path: string | null): boolean {
  return path !== null && /\.py[wi]?$/i.test(path);
}

/** Select line: every selection range grown to the whole lines it touches. */
export function selectLinesSelection(state: EditorState): EditorSelection {
  const ranges = state.selection.ranges.map((range) =>
    lineSelection(state.doc, withFolds(state, selectedLineSpan(state, range))),
  );
  return EditorSelection.create(ranges, state.selection.mainIndex);
}

/**
 * The selection for the Python block around the line holding `pos`. With
 * `python` false (a text or data file), the line.
 */
export function blockSelectionAt(state: EditorState, pos: number, python: boolean): SelectionRange {
  const line = state.doc.lineAt(pos).number;
  const span = python ? blockSpanAt(state, pos) : { first: line, last: line };
  return lineSelection(state.doc, withFolds(state, span));
}

/**
 * Select Python block: the block around the cursor's line (around the first
 * selected line when there is a selection, so repeating it changes nothing).
 */
export function selectBlockSelection(state: EditorState, python: boolean): EditorSelection {
  const main = state.selection.main;
  const pos = main.empty ? main.head : main.from;
  return EditorSelection.create([blockSelectionAt(state, pos, python)]);
}
