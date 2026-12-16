import { python } from "@codemirror/lang-python";
import { codeFolding, foldEffect } from "@codemirror/language";
import { EditorSelection, EditorState, Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import {
  anchorLineSpan,
  blockRangeAt,
  blockSelectionAt,
  blockSpanAt,
  isPythonPath,
  lineRange,
  lineSelection,
  selectBlockSelection,
  selectedLineSpan,
  selectLinesSelection,
  withFolds,
} from "./lineSelect";

const CODE = [
  "import math", // 1
  "", // 2
  "@cache", // 3
  "@timed", // 4
  "def area(shapes):", // 5
  "    # add them up", // 6
  "    total = 0", // 7
  "", // 8
  "    for shape in shapes:", // 9
  "        if shape.kind == 'circle':", // 10
  "            total += math.pi * shape.r ** 2", // 11
  "        elif shape.kind == 'square':", // 12
  "            total += shape.side ** 2", // 13
  "        else:", // 14
  "            total += 0", // 15
  "    return total", // 16
  "", // 17
  "result = area(", // 18
  "    load(", // 19
  "        'shapes.csv',", // 20
  "    ),", // 21
  ")", // 22
  "print(result)", // 23
  "try:", // 24
  "    risky()", // 25
  "except ValueError:", // 26
  "    pass", // 27
  "finally:", // 28
  "    done = True", // 29
  "", // 30
  "class Shape:", // 31
  "    kind = 'circle'", // 32
  "", // 33
  "    def grow(self):", // 34
  "        self.r += 1", // 35
].join("\n");

function py(doc: string): EditorState {
  return EditorState.create({ doc, extensions: [python(), codeFolding()] });
}

/** The block's lines when asked from the given 1-based line. */
function block(state: EditorState, line: number): [number, number] {
  const span = blockSpanAt(state, state.doc.line(line).from);
  return [span.first, span.last];
}

describe("lineRange", () => {
  const doc = Text.of(["one", "", "three", "four"]);

  it("takes a line with its newline", () => {
    expect(lineRange(doc, 1, 1)).toEqual({ from: 0, to: 4 });
    expect(doc.sliceString(0, 4)).toBe("one\n");
  });

  it("gives a blank line a range, so it can look selected", () => {
    expect(lineRange(doc, 2, 2)).toEqual({ from: 4, to: 5 });
  });

  it("ends the last line at the end of the document, adding nothing", () => {
    expect(lineRange(doc, 4, 4)).toEqual({ from: 11, to: 15 });
    expect(doc.length).toBe(15);
  });

  it("takes several lines, in either order", () => {
    expect(lineRange(doc, 1, 3)).toEqual({ from: 0, to: 11 });
    expect(lineRange(doc, 3, 1)).toEqual({ from: 0, to: 11 });
  });

  it("clamps lines outside the document", () => {
    expect(lineRange(doc, 0, 99)).toEqual({ from: 0, to: 15 });
    expect(lineRange(doc, 99, 99)).toEqual({ from: 11, to: 15 });
  });

  it("copes with an empty document and a final empty line", () => {
    expect(lineRange(Text.of([""]), 1, 1)).toEqual({ from: 0, to: 0 });
    const trailing = Text.of(["a", ""]);
    expect(lineRange(trailing, 1, 1)).toEqual({ from: 0, to: 2 });
    expect(lineRange(trailing, 2, 2)).toEqual({ from: 2, to: 2 });
  });
});

describe("lineSelection", () => {
  const doc = Text.of(["one", "two", "three", "four"]);
  const span = (n: number) => ({ first: n, last: n });

  it("selects forwards from the anchor line", () => {
    const range = lineSelection(doc, span(2), span(3));
    expect([range.anchor, range.head]).toEqual([4, 14]);
  });

  it("selects backwards and keeps the anchor line selected", () => {
    const range = lineSelection(doc, span(3), span(1));
    expect([range.anchor, range.head]).toEqual([14, 0]);
    expect(doc.sliceString(range.from, range.to)).toBe("one\ntwo\nthree\n");
  });

  it("selects just the anchor line when the head is the same line", () => {
    const range = lineSelection(doc, span(4));
    expect([range.anchor, range.head]).toEqual([14, 18]);
  });

  it("covers every line of a multi-line anchor and head", () => {
    const range = lineSelection(doc, { first: 2, last: 3 }, span(1));
    expect(doc.sliceString(range.from, range.to)).toBe("one\ntwo\nthree\n");
    expect(range.head).toBe(0);
  });
});

describe("extending an existing selection", () => {
  const state = (anchor: number, head: number) =>
    EditorState.create({ doc: "one\ntwo\nthree\nfour", selection: { anchor, head } });

  it("finds the lines a selection covers", () => {
    const s = state(4, 8);
    expect(selectedLineSpan(s, s.selection.main)).toEqual({ first: 2, last: 2 });
    const cursor = state(9, 9);
    expect(selectedLineSpan(cursor, cursor.selection.main)).toEqual({ first: 3, last: 3 });
    const partial = state(1, 10);
    expect(selectedLineSpan(partial, partial.selection.main)).toEqual({ first: 1, last: 3 });
  });

  it("finds the anchor line of forward, backward and empty selections", () => {
    expect(anchorLineSpan(state(4, 14))).toEqual({ first: 2, last: 2 });
    // Lines 2-3 selected backwards: the anchor sits at the start of line 4.
    expect(anchorLineSpan(state(14, 4))).toEqual({ first: 3, last: 3 });
    expect(anchorLineSpan(state(9, 9))).toEqual({ first: 3, last: 3 });
    expect(anchorLineSpan(state(18, 14))).toEqual({ first: 4, last: 4 });
  });

  it("Select line grows every range to whole lines and is stable when repeated", () => {
    const once = selectLinesSelection(state(5, 5));
    expect([once.main.from, once.main.to]).toEqual([4, 8]);
    const again = selectLinesSelection(
      EditorState.create({ doc: "one\ntwo\nthree\nfour", selection: once }),
    );
    expect([again.main.from, again.main.to]).toEqual([4, 8]);
    const partial = selectLinesSelection(state(1, 10));
    expect([partial.main.from, partial.main.to]).toEqual([0, 14]);
  });

  it("Select line works in a file that is not Python", () => {
    const text = EditorState.create({ doc: "a,b\n1,2\n", selection: { anchor: 5 } });
    const range = selectLinesSelection(text).main;
    expect(text.sliceDoc(range.from, range.to)).toBe("1,2\n");
  });
});

describe("blockSpanAt", () => {
  const state = py(CODE);

  it("selects the whole function, decorators included, from its header", () => {
    expect(block(state, 5)).toEqual([3, 16]);
  });

  it("selects the decorated function from a decorator line", () => {
    expect(block(state, 3)).toEqual([3, 16]);
    expect(block(state, 4)).toEqual([3, 16]);
  });

  it("selects the inner loop from the loop's header", () => {
    expect(block(state, 9)).toEqual([9, 15]);
  });

  it("selects the whole if statement from if, elif and else", () => {
    expect(block(state, 10)).toEqual([10, 15]);
    expect(block(state, 12)).toEqual([10, 15]);
    expect(block(state, 14)).toEqual([10, 15]);
  });

  it("selects the enclosing block from a one-line statement inside it", () => {
    expect(block(state, 11)).toEqual([10, 15]);
    expect(block(state, 7)).toEqual([3, 16]);
    expect(block(state, 16)).toEqual([3, 16]);
  });

  it("selects the whole statement from any line of a call that spans lines", () => {
    for (const line of [18, 19, 20, 21, 22]) expect(block(state, line)).toEqual([18, 22]);
  });

  it("treats comments and blank lines inside a block as part of it", () => {
    expect(block(state, 6)).toEqual([3, 16]);
    expect(block(state, 8)).toEqual([3, 16]);
  });

  it("falls back to the line for top-level blank lines and one-line statements", () => {
    expect(block(state, 1)).toEqual([1, 1]);
    expect(block(state, 2)).toEqual([2, 2]);
    expect(block(state, 17)).toEqual([17, 17]);
    expect(block(state, 23)).toEqual([23, 23]);
    expect(block(state, 30)).toEqual([30, 30]);
  });

  it("selects a whole try statement from try, except and finally", () => {
    for (const line of [24, 25, 26, 28, 29]) expect(block(state, line)).toEqual([24, 29]);
  });

  it("selects a class from its header and a method from the method's", () => {
    expect(block(state, 31)).toEqual([31, 35]);
    expect(block(state, 32)).toEqual([31, 35]);
    expect(block(state, 34)).toEqual([34, 35]);
    expect(block(state, 35)).toEqual([34, 35]);
  });

  it("handles the first and the last line of the document", () => {
    const s = py("for i in range(3):\n    print(i)");
    expect(block(s, 1)).toEqual([1, 2]);
    expect(block(s, 2)).toEqual([1, 2]);
    expect(blockRangeAt(s, 0)).toEqual({ from: 0, to: s.doc.length });
  });

  it("handles while, with and match", () => {
    const s = py(
      [
        "while True:",
        "    break",
        "with open(p) as f:",
        "    data = f.read()",
        "match command:",
        "    case 'go':",
        "        move()",
        "    case _:",
        "        pass",
      ].join("\n"),
    );
    expect(block(s, 1)).toEqual([1, 2]);
    expect(block(s, 4)).toEqual([3, 4]);
    expect(block(s, 5)).toEqual([5, 9]);
    expect(block(s, 6)).toEqual([5, 9]);
    expect(block(s, 9)).toEqual([5, 9]);
  });

  it("selects a multi-line string statement as one statement", () => {
    const s = py('x = 1\n"""\nnotes\n"""\ny = 2');
    expect(block(s, 3)).toEqual([2, 4]);
  });

  it("falls back to the line where the code does not parse", () => {
    const broken = py(["def area(shapes:", "    total = 0", "    return total"].join("\n"));
    expect(block(broken, 1)).toEqual([1, 1]);
    const unfinished = py("x = 1\nfor i in range(3):");
    expect(block(unfinished, 2)).toEqual([2, 2]);
    const halfCall = py("result = area(\n    load(\nprint(1)");
    expect(block(halfCall, 2)).toEqual([2, 2]);
  });

  it("does not let a mistake elsewhere stop a clean block being selected", () => {
    const s = py(
      ["for i in range(3):", "    print(i)", "", "x = = 2", "while x:", "    x -= 1"].join("\n"),
    );
    expect(block(s, 1)).toEqual([1, 2]);
    expect(block(s, 4)).toEqual([4, 4]);
    expect(block(s, 5)).toEqual([5, 6]);
  });

  it("falls back to the line when the file is not Python", () => {
    const text = EditorState.create({ doc: "for a in b:\n    c\n" });
    expect(blockSpanAt(text, 0)).toEqual({ first: 1, last: 1 });
    const range = blockSelectionAt(py("for a in b:\n    c\n"), 0, false);
    expect([range.from, range.to]).toEqual([0, 12]);
  });

  it("gives whole lines as a range, newline included", () => {
    const { from, to } = blockRangeAt(state, state.doc.line(9).from);
    expect(from).toBe(state.doc.line(9).from);
    expect(to).toBe(state.doc.line(16).from);
  });
});

describe("Select Python block", () => {
  it("acts on the cursor's line and changes nothing when repeated", () => {
    const base = py(CODE);
    const at = base.update({ selection: { anchor: base.doc.line(12).from + 10 } }).state;
    const once = selectBlockSelection(at, true);
    expect([once.main.from, once.main.to]).toEqual([
      base.doc.line(10).from,
      base.doc.line(16).from,
    ]);
    const again = selectBlockSelection(at.update({ selection: once }).state, true);
    expect(again.eq(once)).toBe(true);
  });
});

describe("folded code", () => {
  it("selects the hidden lines along with a folded header", () => {
    const base = py(CODE);
    const header = base.doc.line(9);
    const folded = base.update({
      effects: foldEffect.of({ from: header.to, to: base.doc.line(15).to }),
    }).state;
    expect(withFolds(folded, { first: 9, last: 9 })).toEqual({ first: 9, last: 15 });
    expect(withFolds(folded, { first: 7, last: 9 })).toEqual({ first: 7, last: 15 });
    expect(withFolds(folded, { first: 7, last: 8 })).toEqual({ first: 7, last: 8 });
    expect(withFolds(base, { first: 9, last: 9 })).toEqual({ first: 9, last: 9 });

    const cursor = folded.update({ selection: EditorSelection.cursor(header.from) }).state;
    const line = selectLinesSelection(cursor).main;
    expect([line.from, line.to]).toEqual([header.from, base.doc.line(16).from]);
  });

  it("follows a fold inside a fold", () => {
    const base = py(CODE);
    const state = base.update({
      effects: [
        foldEffect.of({ from: base.doc.line(5).to, to: base.doc.line(9).to }),
        foldEffect.of({ from: base.doc.line(9).to, to: base.doc.line(15).to }),
      ],
    }).state;
    expect(withFolds(state, { first: 5, last: 5 })).toEqual({ first: 5, last: 15 });
  });
});

describe("isPythonPath", () => {
  it("knows Python files by their extension", () => {
    expect(isPythonPath("/p/a.py")).toBe(true);
    expect(isPythonPath("/p/A.PY")).toBe(true);
    expect(isPythonPath("/p/stubs.pyi")).toBe(true);
    expect(isPythonPath("/p/data.csv")).toBe(false);
    expect(isPythonPath("/p/notes.txt")).toBe(false);
    expect(isPythonPath(null)).toBe(false);
  });
});
