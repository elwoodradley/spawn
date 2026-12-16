// @vitest-environment jsdom
import { python } from "@codemirror/lang-python";
import { codeFolding, foldEffect } from "@codemirror/language";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import { inlineValuesPath } from "./inlineValues/decorations";
import {
  LINE_NUMBER_TIP,
  selectableLineNumbers,
  selectLine,
  selectPythonBlock,
} from "./lineNumbers";

// jsdom has no layout; give CodeMirror's measuring code inert rectangles.
const emptyRect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };
Range.prototype.getClientRects = () =>
  ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => ({ ...emptyRect, toJSON: () => emptyRect });

const CODE = "def f(x):\n    y = x\n    return y\n\nprint(f(1))";

let view: EditorView | undefined;
const numbers = new Compartment();

function open(doc: string, path: string | null, withNumbers = true): EditorView {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      extensions: [
        numbers.of(withNumbers ? selectableLineNumbers() : []),
        python(),
        codeFolding(),
        inlineValuesPath.of(path),
      ],
    }),
  });
  return view;
}

function gutter(v: EditorView): HTMLElement {
  const el = v.dom.querySelector<HTMLElement>(".cm-gutter.cm-lineNumbers");
  if (!el) throw new Error("no line-number gutter");
  return el;
}

/** Without layout every gutter event lands on the first row, which is enough here. */
function press(v: EditorView, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
    button: 0,
    ...init,
  });
  gutter(v).dispatchEvent(event);
  return event;
}

function release(): void {
  document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
}

function selected(v: EditorView): string {
  const { from, to } = v.state.selection.main;
  return v.state.sliceDoc(from, to);
}

afterEach(() => {
  release();
  view?.destroy();
  view = undefined;
});

describe("the line-number gutter", () => {
  it("explains its gestures in a tooltip", () => {
    const v = open(CODE, "/p/a.py");
    expect(gutter(v).title).toBe(LINE_NUMBER_TIP);
    expect(LINE_NUMBER_TIP).toBe(
      "Click to select the line. Drag or Shift-click for more lines. Double-click to select the whole block.",
    );
  });

  it("puts the tooltip back when line numbers are turned off and on again", () => {
    const v = open(CODE, "/p/a.py");
    v.dispatch({ effects: numbers.reconfigure([]) });
    expect(v.dom.querySelector(".cm-lineNumbers")).toBeNull();
    v.dispatch({ effects: numbers.reconfigure(selectableLineNumbers()) });
    v.dispatch({ selection: { anchor: 1 } });
    expect(gutter(v).title).toBe(LINE_NUMBER_TIP);
  });

  it("selects the whole line, newline included, on a click", () => {
    const v = open(CODE, "/p/a.py");
    const event = press(v, { detail: 1 });
    expect(selected(v)).toBe("def f(x):\n");
    expect(event.defaultPrevented).toBe(true);
    expect(v.state.doc.toString()).toBe(CODE);
  });

  it("selects the block on the second press of a double-click", () => {
    const v = open(CODE, "/p/a.py");
    press(v, { detail: 1 });
    release();
    press(v, { detail: 2 });
    expect(selected(v)).toBe("def f(x):\n    y = x\n    return y\n");
  });

  it("still selects the block when the first press was never released", () => {
    const v = open(CODE, "/p/a.py");
    press(v, { detail: 1 });
    press(v, { detail: 2 });
    expect(selected(v)).toBe("def f(x):\n    y = x\n    return y\n");
  });

  it("selects only the line on a double-click in a file that is not Python", () => {
    const v = open(CODE, "/p/notes.txt");
    press(v, { detail: 2 });
    expect(selected(v)).toBe("def f(x):\n");
  });

  it("extends backwards by whole lines on a Shift-click, keeping the first line", () => {
    const v = open(CODE, "/p/a.py");
    v.dispatch({ selection: { anchor: v.state.doc.line(3).from + 4 } });
    press(v, { detail: 1, shiftKey: true });
    expect(selected(v)).toBe("def f(x):\n    y = x\n    return y\n");
    expect(v.state.selection.main.head).toBe(0);
  });

  it("selects the hidden lines with a folded header", () => {
    const v = open(CODE, "/p/a.py");
    v.dispatch({
      effects: foldEffect.of({ from: v.state.doc.line(1).to, to: v.state.doc.line(3).to }),
    });
    press(v, { detail: 1 });
    expect(selected(v)).toBe("def f(x):\n    y = x\n    return y\n");
  });

  it("ignores other mouse buttons", () => {
    const v = open(CODE, "/p/a.py");
    const event = press(v, { button: 2 });
    expect(v.state.selection.main.empty).toBe(true);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe("the commands", () => {
  it("select the line and the block without line numbers showing", () => {
    const v = open(CODE, "/p/a.py", false);
    expect(v.dom.querySelector(".cm-lineNumbers")).toBeNull();
    v.dispatch({ selection: { anchor: v.state.doc.line(2).from + 6 } });
    expect(selectLine(v)).toBe(true);
    expect(selected(v)).toBe("    y = x\n");
    v.dispatch({ selection: { anchor: v.state.doc.line(2).from + 6 } });
    expect(selectPythonBlock(v)).toBe(true);
    expect(selected(v)).toBe("def f(x):\n    y = x\n    return y\n");
    expect(v.state.doc.toString()).toBe(CODE);
  });

  it("select the last line to the end of the document", () => {
    const v = open(CODE, "/p/a.py");
    v.dispatch({ selection: { anchor: v.state.doc.length } });
    selectLine(v);
    expect(selected(v)).toBe("print(f(1))");
    expect(v.state.doc.toString()).toBe(CODE);
  });

  it("Select Python block falls back to the line outside Python", () => {
    const v = open(CODE, "/p/data.csv");
    v.dispatch({ selection: { anchor: v.state.doc.line(2).from } });
    selectPythonBlock(v);
    expect(selected(v)).toBe("    y = x\n");
  });
});
