/**
 * Line numbers you can select with: click a number for the line, drag or
 * Shift-click for more lines, double-click for the whole Python block. Plus
 * the two commands that do the same from the keyboard, which work whether or
 * not line numbers are showing.
 *
 * The handlers sit on the line-number gutter alone. The fold gutter and the
 * cell (`%%`) gutter keep their own clicks, and a later breakpoint gutter
 * can have its own too. Selecting never runs anything.
 */
import { EditorSelection, type Extension, type SelectionRange } from "@codemirror/state";
import {
  type BlockInfo,
  type Command,
  type EditorView,
  lineNumbers,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";

import { inlineValuesPath } from "./inlineValues/decorations";
import {
  anchorLineSpan,
  blockSelectionAt,
  isPythonPath,
  lineSelection,
  selectBlockSelection,
  selectLinesSelection,
  withFolds,
  type LineSpan,
} from "./lineSelect";

export const LINE_NUMBER_TIP =
  "Click to select the line. Drag or Shift-click for more lines. Double-click to select the whole block.";

/** How often a drag held above or below the editor scrolls it. */
const DRAG_SCROLL_MS = 50;
/** The most lines one scroll step moves, however far outside the mouse is. */
const DRAG_SCROLL_MAX_LINES = 4;

function isPythonDocument(view: EditorView): boolean {
  return isPythonPath(view.state.facet(inlineValuesPath));
}

function setSelection(view: EditorView, range: SelectionRange): void {
  if (view.state.selection.ranges.length === 1 && view.state.selection.main.eq(range)) return;
  view.dispatch({ selection: EditorSelection.create([range]), userEvent: "select.pointer" });
}

/** The document lines one row of the gutter stands for (more when folded). */
function rowSpan(view: EditorView, row: BlockInfo): LineSpan {
  const doc = view.state.doc;
  return withFolds(view.state, {
    first: doc.lineAt(row.from).number,
    last: doc.lineAt(row.to).number,
  });
}

/** Ends the drag in progress, if any. One view, so one drag at a time. */
let endDrag: (() => void) | null = null;

/**
 * Follow the mouse until the button is released, selecting whole lines from
 * `anchor` to the row under it. Held above or below the editor, the editor
 * scrolls and the selection grows with it.
 */
function startDrag(view: EditorView, anchor: LineSpan, start: MouseEvent): void {
  endDrag?.();
  const page = view.dom.ownerDocument;
  let y = start.clientY;
  let timer: ReturnType<typeof setInterval> | null = null;

  const outside = (): number => {
    const rect = view.scrollDOM.getBoundingClientRect();
    if (y < rect.top) return y - rect.top;
    if (y > rect.bottom) return y - rect.bottom;
    return 0;
  };
  const extend = (): void => {
    const rect = view.scrollDOM.getBoundingClientRect();
    const inside = Math.max(rect.top + 1, Math.min(rect.bottom - 1, y));
    const row = view.lineBlockAtHeight(inside - view.documentTop);
    setSelection(view, lineSelection(view.state.doc, anchor, rowSpan(view, row)));
  };
  const stopScrolling = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const scroll = (): void => {
    const over = outside();
    if (over === 0 || !view.dom.isConnected) {
      stopScrolling();
      return;
    }
    const lineHeight = view.defaultLineHeight;
    const lines = Math.min(DRAG_SCROLL_MAX_LINES, 1 + Math.floor(Math.abs(over) / lineHeight));
    view.scrollDOM.scrollTop += Math.sign(over) * lines * lineHeight;
    extend();
  };
  const move = (event: MouseEvent): void => {
    // The button was released somewhere that did not tell us.
    if (event.buttons === 0) {
      stop();
      return;
    }
    y = event.clientY;
    extend();
    if (outside() === 0) stopScrolling();
    else timer ??= setInterval(scroll, DRAG_SCROLL_MS);
  };
  const stop = (): void => {
    stopScrolling();
    page.removeEventListener("mousemove", move);
    page.removeEventListener("mouseup", stop);
    if (endDrag === stop) endDrag = null;
  };
  page.addEventListener("mousemove", move);
  page.addEventListener("mouseup", stop);
  endDrag = stop;
}

function onMouseDown(view: EditorView, row: BlockInfo, event: Event): boolean {
  if (!(event instanceof MouseEvent) || event.button !== 0) return false;
  view.focus();
  // The second press of a double-click. The first one selected the line and
  // its drag ended when the button came up, so nothing is in the way here.
  if (event.detail >= 2) {
    endDrag?.();
    setSelection(view, blockSelectionAt(view.state, row.from, isPythonDocument(view)));
    return true;
  }
  const clicked = rowSpan(view, row);
  const anchor = event.shiftKey ? withFolds(view.state, anchorLineSpan(view.state)) : clicked;
  setSelection(view, lineSelection(view.state.doc, anchor, clicked));
  startDrag(view, anchor, event);
  return true;
}

/** Puts the explanation on the line-number gutter, which has no option for one. */
const gutterTip = ViewPlugin.fromClass(
  class {
    private gutter: HTMLElement | null = null;
    constructor(view: EditorView) {
      this.apply(view);
    }
    update(update: ViewUpdate): void {
      this.apply(update.view);
    }
    private apply(view: EditorView): void {
      if (this.gutter?.isConnected) return;
      this.gutter = view.dom.querySelector<HTMLElement>(".cm-gutter.cm-lineNumbers");
      if (this.gutter) this.gutter.title = LINE_NUMBER_TIP;
    }
  },
);

/** The line-number gutter with its selection gestures. */
export function selectableLineNumbers(): Extension {
  return [lineNumbers({ domEventHandlers: { mousedown: onMouseDown } }), gutterTip];
}

/** Select the whole line (or lines) the cursor or selection is on. */
export const selectLine: Command = (view) => {
  view.dispatch({
    selection: selectLinesSelection(view.state),
    userEvent: "select",
    scrollIntoView: true,
  });
  return true;
};

/** Select the Python block around the cursor's line; the line elsewhere. */
export const selectPythonBlock: Command = (view) => {
  view.dispatch({
    selection: selectBlockSelection(view.state, isPythonDocument(view)),
    userEvent: "select",
  });
  return true;
};
