import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import type { VariableInfo } from "../../pool/protocol";
import { inlineValuesExtension, inlineValuesPath, refreshInlineValues } from "./decorations";
import { clearInlineValues, recordExec } from "./store";

function v(name: string, summary: string): VariableInfo {
  return { name, type: "int", summary, shape: null, dtype: null, size: null, device: null };
}

/** The 1-based lines that carry a label. */
function labelled(state: EditorState): number[] {
  const lines: number[] = [];
  for (const source of state.facet(EditorView.decorations)) {
    if (typeof source === "function") continue;
    const cursor = source.iter();
    for (; cursor.value; cursor.next()) lines.push(state.doc.lineAt(cursor.from).number);
  }
  return lines;
}

function open(doc: string, path: string): EditorState {
  return EditorState.create({
    doc,
    extensions: [inlineValuesExtension(true), inlineValuesPath.of(path)],
  });
}

afterEach(() => clearInlineValues());

describe("inline value labels in the editor", () => {
  const doc = "total = 0\nprint(total)\ntotal = 45\nother = 1";
  const fresh = [
    { line: 1, names: ["total"], text: "total = 0" },
    { line: 3, names: ["total"], text: "total = 45" },
    { line: 4, names: ["other"], text: "other = 1" },
  ];
  const variables = [v("total", "45"), v("other", "1")];

  it("show a repeated name once, on its last assignment", () => {
    recordExec("/a.py", { from: 1, to: 4 }, fresh, variables);
    expect(labelled(open(doc, "/a.py"))).toEqual([3, 4]);
  });

  it("hide the label of a line edited since the run, and bring it back when undone", () => {
    recordExec("/a.py", { from: 1, to: 4 }, fresh, variables);
    const state = open(doc, "/a.py");
    const line = state.doc.line(3);
    const edited = state.update({ changes: { from: line.to, insert: "0" } }).state;
    expect(edited.doc.line(3).text).toBe("total = 450");
    expect(labelled(edited)).toEqual([4]);
    const undone = edited.update({ changes: { from: line.to, to: line.to + 1 } }).state;
    expect(labelled(undone)).toEqual([3, 4]);
  });

  it("hide labels below an inserted line until the code runs again", () => {
    recordExec("/a.py", { from: 1, to: 4 }, fresh, variables);
    const state = open(doc, "/a.py");
    expect(labelled(state.update({ changes: { from: 0, insert: "# new\n" } }).state)).toEqual([]);
  });

  it("show nothing in a file that did not run, whatever names it shares", () => {
    recordExec("/a.py", { from: 1, to: 4 }, fresh, variables);
    expect(labelled(open(doc, "/b.py"))).toEqual([]);
  });

  it("disappear after a failed run of the same lines", () => {
    recordExec("/a.py", { from: 1, to: 4 }, fresh, variables);
    const state = open(doc, "/a.py");
    recordExec("/a.py", { from: 1, to: 4 }, fresh, variables, { ok: false });
    expect(labelled(state.update({ effects: refreshInlineValues.of(null) }).state)).toEqual([]);
  });

  it("are not there at all when the setting is off", () => {
    recordExec("/a.py", { from: 1, to: 4 }, fresh, variables);
    const off = EditorState.create({
      doc,
      extensions: [inlineValuesExtension(false), inlineValuesPath.of("/a.py")],
    });
    expect(labelled(off)).toEqual([]);
  });
});
