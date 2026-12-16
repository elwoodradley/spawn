import { describe, expect, it } from "vitest";

import type { VariableInfo } from "../../pool/protocol";
import { findAssignments } from "./assignments";
import {
  clearInlineValues,
  createInlineStore,
  inlineEntries,
  recordExec,
  type FreshAssignment,
  type InlineStore,
} from "./store";

function v(name: string, summary: string): VariableInfo {
  return { name, type: "int", summary, shape: null, dtype: null, size: null, device: null };
}

/** Run `code` as lines `startLine`... of `path`, as the console hook does. */
function run(
  store: InlineStore,
  path: string,
  code: string,
  variables: VariableInfo[],
  options: { startLine?: number; ok?: boolean; docLines?: string[] } = {},
): void {
  const startLine = options.startLine ?? 1;
  const fresh: FreshAssignment[] = findAssignments(code).map((a) => ({
    line: startLine + a.index,
    names: a.names,
    text: a.text,
    scope: a.scope,
  }));
  const executed = { from: startLine, to: startLine + code.split("\n").length - 1 };
  store.record(path, executed, fresh, variables, { ok: options.ok, docLines: options.docLines });
}

/** `[line, label]` for every label a file shows. */
const shown = (store: InlineStore, path: string) =>
  store.entries(path).map((e) => [e.line, e.label]);

describe("a name assigned more than once", () => {
  it("is shown only on the last assignment, not beside `total = 0`", () => {
    const store = createInlineStore();
    run(store, "/a.py", "total = 0\nprint(total)\ntotal = 45", [v("total", "45")]);
    expect(shown(store, "/a.py")).toEqual([[3, "45"]]);
  });

  it("is shown on the last of several plain statements, augmented ones included", () => {
    const store = createInlineStore();
    run(store, "/a.py", "n = 1\nn += 4\nm = n\nn *= 2", [v("n", "10"), v("m", "5")]);
    expect(shown(store, "/a.py")).toEqual([
      [3, "5"],
      [4, "10"],
    ]);
  });

  it("moves to the cell that ran last, wherever it is in the file", () => {
    const store = createInlineStore();
    const doc = ["total = 0", "# %%", "total = 45"];
    run(store, "/a.py", doc.join("\n"), [v("total", "45")]);
    expect(shown(store, "/a.py")).toEqual([[3, "45"]]);
    // Run only the first cell again: the name now holds what line 1 gave it.
    run(store, "/a.py", "total = 0", [v("total", "0")], { docLines: doc });
    expect(shown(store, "/a.py")).toEqual([[1, "0"]]);
  });

  it("shows only the names a line still stands for when it assigns several", () => {
    const store = createInlineStore();
    run(store, "/a.py", "a, b = 1, 2\nb = 5", [v("a", "1"), v("b", "5")]);
    expect(shown(store, "/a.py")).toEqual([
      [1, "a: 1"],
      [2, "5"],
    ]);
  });
});

describe("loops", () => {
  it("label neither the starting value nor the line inside the loop", () => {
    const store = createInlineStore();
    const code = "total = 0\nfor i in range(10):\n    total += i\nprint(total)";
    run(store, "/a.py", code, [v("total", "45"), v("i", "9")]);
    expect(shown(store, "/a.py")).toEqual([]);
  });

  it("never label a loop target", () => {
    const store = createInlineStore();
    run(store, "/a.py", "for epoch in range(3):\n    pass", [v("epoch", "2")]);
    expect(shown(store, "/a.py")).toEqual([]);
  });

  it("label a name the loop body alone assigns, and a plain statement after the loop", () => {
    const store = createInlineStore();
    const code =
      "for i in range(3):\n    loss = step(i)\ntotal = 0\nfor j in xs:\n    total += j\ntotal = 99";
    run(store, "/a.py", code, [v("loss", "0.5"), v("total", "99"), v("i", "2")]);
    expect(shown(store, "/a.py")).toEqual([
      [2, "0.5"],
      [6, "99"],
    ]);
  });

  it("do not label a while loop's counter", () => {
    const store = createInlineStore();
    run(store, "/a.py", "n = 10\nwhile n > 0:\n    n -= 1", [v("n", "0")]);
    expect(shown(store, "/a.py")).toEqual([]);
  });
});

describe("branches", () => {
  it("do not claim a value the skipped branch never assigned", () => {
    const store = createInlineStore();
    run(store, "/a.py", "x = 1\nif False:\n    x = 2", [v("x", "1")]);
    expect(shown(store, "/a.py")).toEqual([]);
  });

  it("label neither side of an if/else that assigns the same name", () => {
    const store = createInlineStore();
    const code = "if flag:\n    mode = 'a'\nelse:\n    mode = 'b'";
    run(store, "/a.py", code, [v("mode", "'b'")]);
    expect(shown(store, "/a.py")).toEqual([]);
  });

  it("label a branch that visibly created the name", () => {
    const store = createInlineStore();
    run(store, "/a.py", "if True:\n    device = 'cpu'", [v("device", "'cpu'")]);
    expect(shown(store, "/a.py")).toEqual([[2, "'cpu'"]]);
  });

  it("do not label a skipped branch with a value that came from somewhere else", () => {
    const store = createInlineStore();
    run(store, "/a.py", "y = 7", [v("y", "7")]);
    const doc = ["y = 7", "# %%", "if False:", "    y = 2"];
    run(store, "/a.py", "if False:\n    y = 2", [v("y", "7")], { startLine: 3, docLines: doc });
    expect(shown(store, "/a.py")).toEqual([[1, "7"]]);
    // Run with nothing in the file at all: the name was typed in the console.
    const other = createInlineStore();
    other.note([v("z", "3")]);
    run(other, "/b.py", "if False:\n    z = 9", [v("z", "3")]);
    expect(shown(other, "/b.py")).toEqual([]);
  });

  it("keep a branch's label when the same cell runs again with the same result", () => {
    const store = createInlineStore();
    const code = "if True:\n    device = 'cpu'";
    run(store, "/a.py", code, [v("device", "'cpu'")]);
    run(store, "/a.py", code, [v("device", "'cpu'")], { docLines: code.split("\n") });
    expect(shown(store, "/a.py")).toEqual([[2, "'cpu'"]]);
  });
});

describe("a cell that failed", () => {
  it("labels nothing it ran, and nothing older for the names it touched", () => {
    const store = createInlineStore();
    const doc = ["x = 1", "y = 2", "# %%", "x = 5", "z = boom()"];
    run(store, "/a.py", "x = 1\ny = 2", [v("x", "1"), v("y", "2")]);
    expect(shown(store, "/a.py")).toEqual([
      [1, "1"],
      [2, "2"],
    ]);
    run(store, "/a.py", "x = 5\nz = boom()", [v("x", "5"), v("y", "2")], {
      startLine: 4,
      ok: false,
      docLines: doc,
    });
    // `x = 1` must not show 5; `y` was not touched and still holds 2.
    expect(shown(store, "/a.py")).toEqual([[2, "2"]]);
  });

  it("drops the labels its lines had from an earlier good run", () => {
    const store = createInlineStore();
    run(store, "/a.py", "x = 1", [v("x", "1")]);
    run(store, "/a.py", "x = 1", [v("x", "1")], { ok: false });
    expect(shown(store, "/a.py")).toEqual([]);
    run(store, "/a.py", "x = 1", [v("x", "1")]);
    expect(shown(store, "/a.py")).toEqual([[1, "1"]]);
  });
});

describe("edits after a run", () => {
  it("forget recorded lines that no longer say what ran", () => {
    const store = createInlineStore();
    run(store, "/a.py", "a = 1\nb = 2\n# %%\nc = 3", [v("a", "1"), v("b", "2"), v("c", "3")]);
    // Line 2 was edited, then only the second cell ran again.
    const doc = ["a = 1", "b = 20", "# %%", "c = 3"];
    run(store, "/a.py", "c = 3", [v("a", "1"), v("b", "2"), v("c", "3")], {
      startLine: 4,
      docLines: doc,
    });
    expect(shown(store, "/a.py")).toEqual([
      [1, "1"],
      [4, "3"],
    ]);
  });

  it("keep the text that ran, so the editor can hide a label once its line differs", () => {
    const store = createInlineStore();
    run(store, "/a.py", "x = 1", [v("x", "1")]);
    expect(store.entries("/a.py")[0]?.text).toBe("x = 1");
  });
});

describe("the same name in two files", () => {
  it("labels only the file whose run assigned it last", () => {
    const store = createInlineStore();
    run(store, "/a.py", "data = load()\nonly_a = 1", [v("data", "list[3]"), v("only_a", "1")]);
    run(store, "/b.py", "data = other()", [v("data", "list[9]"), v("only_a", "1")]);
    expect(shown(store, "/a.py")).toEqual([[2, "1"]]);
    expect(shown(store, "/b.py")).toEqual([[1, "list[9]"]]);
    run(store, "/a.py", "data = load()\nonly_a = 1", [v("data", "list[3]"), v("only_a", "1")]);
    expect(shown(store, "/a.py")).toEqual([
      [1, "list[3]"],
      [2, "1"],
    ]);
    expect(shown(store, "/b.py")).toEqual([]);
  });

  it("does not label a file that never ran with a name another file defined", () => {
    const store = createInlineStore();
    run(store, "/a.py", "x = 1", [v("x", "1")]);
    expect(shown(store, "/b.py")).toEqual([]);
    run(store, "/b.py", "if False:\n    x = 2", [v("x", "1")]);
    expect(shown(store, "/b.py")).toEqual([]);
    expect(shown(store, "/a.py")).toEqual([[1, "1"]]);
  });
});

describe("labels follow the console", () => {
  it("keeps only names the console knows", () => {
    const store = createInlineStore();
    run(store, "/a.py", "x = 1\nghost = f()", [v("x", "1")]);
    expect(store.entries("/a.py")).toEqual([
      {
        line: 1,
        names: ["x"],
        text: "x = 1",
        label: "1",
        title:
          "What `x` holds in the Interactive Console now (after the last run), not a record of this line.\nx: int 1",
      },
    ]);
  });

  it("says in the tooltip what a label for several names is", () => {
    const store = createInlineStore();
    run(store, "/a.py", "a, b = 1, 2", [v("a", "1"), v("b", "2")]);
    expect(store.entries("/a.py")[0]?.label).toBe("a: 1  b: 2");
    expect(store.entries("/a.py")[0]?.title).toBe(
      "What `a` and `b` hold in the Interactive Console now (after the last run), not a record of this line.\na: int 1\nb: int 2",
    );
  });

  it("relabels lines outside the run from the current values", () => {
    const store = createInlineStore();
    const doc = ["x = 1", "y = 2"];
    run(store, "/a.py", doc.join("\n"), [v("x", "1"), v("y", "2")]);
    // A later cell changed x in place (say, a list that grew).
    run(store, "/a.py", "y = 2", [v("x", "5"), v("y", "2")], { startLine: 2, docLines: doc });
    expect(shown(store, "/a.py")).toEqual([
      [1, "5"],
      [2, "2"],
    ]);
  });

  it("drops lines whose names are gone, and follows a run outside any file", () => {
    const store = createInlineStore();
    run(store, "/a.py", "w = 0\nz = 0", [v("w", "0"), v("z", "0")]);
    store.note([v("w", "3")]);
    expect(shown(store, "/a.py")).toEqual([[1, "3"]]);
  });
});

describe("the module store", () => {
  it("keeps values per path and clears them", () => {
    const one = [{ line: 1, names: ["x"], text: "x = 1" }];
    const two = [{ line: 1, names: ["y"], text: "y = 1" }];
    recordExec("/a.py", { from: 1, to: 1 }, one, [v("x", "1")]);
    recordExec("/b.py", { from: 1, to: 1 }, two, [v("x", "1"), v("y", "1")]);
    expect(inlineEntries("/a.py")).toHaveLength(1);
    expect(inlineEntries("/b.py")).toHaveLength(1);
    clearInlineValues("/a.py");
    expect(inlineEntries("/a.py")).toHaveLength(0);
    expect(inlineEntries("/b.py")).toHaveLength(1);
    clearInlineValues();
    expect(inlineEntries("/b.py")).toHaveLength(0);
  });
});
