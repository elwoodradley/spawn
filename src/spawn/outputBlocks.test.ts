import { describe, expect, it } from "vitest";

import { OutputModel } from "./output";

const CELL = "Cell · lines 2 to 3 · the console remembers variables";

function model(): OutputModel {
  return new OutputModel({ schedule: () => {} });
}

describe("OutputModel labelled blocks", () => {
  it("starts a block with its label and files later lines under it", () => {
    const m = model();
    m.append("stdout", "before\n");
    const block = m.beginBlock(CELL, "console");
    m.append("stdout", "one\ntwo\n");
    m.appendRich({ kind: "text", text: "3" }, 1);
    m.flush();
    expect(m.lines.map((l) => [l.text, l.block, l.label])).toEqual([
      ["before", undefined, undefined],
      [CELL, block, "console"],
      ["one", block, undefined],
      ["two", block, undefined],
      ["3", block, undefined],
    ]);
  });

  it("keeps output queued before the next label in its own block", () => {
    const m = model();
    const first = m.beginBlock(CELL, "console");
    m.append("stdout", "from the first\n");
    const second = m.beginBlock("Run · fresh Python · a.py", "fresh");
    m.append("stdout", "from the second\n");
    m.flush();
    expect(m.lines.map((l) => l.block)).toEqual([first, first, second, second]);
  });

  it("marks a block as edited on its label and its lines, and takes the mark back", () => {
    const m = model();
    const first = m.beginBlock(CELL, "console");
    m.append("stdout", "old\n");
    const second = m.beginBlock(CELL, "console");
    m.append("stdout", "new\n");
    m.flush();
    const marks = m.marks();
    m.setBlockEdited(first, true);
    expect(m.marks()).toBeGreaterThan(marks);
    expect(m.lines.map((l) => [l.text, l.edited ?? false])).toEqual([
      [`${CELL} · edited since this ran`, true],
      ["old", true],
      [CELL, false],
      ["new", false],
    ]);
    expect(m.text()).toContain("edited since this ran");
    m.setBlockEdited(first, false);
    expect(m.lines.map((l) => [l.text, l.edited ?? false])).toEqual([
      [CELL, false],
      ["old", false],
      [CELL, false],
      ["new", false],
    ]);
    expect(second).toBeGreaterThan(first);
  });

  it("marks lines that arrive after the block was marked", () => {
    const m = model();
    const block = m.beginBlock(CELL, "console");
    m.append("stdout", "still running\n");
    m.setBlockEdited(block, true);
    m.append("stdout", "later\n");
    m.appendRich({ kind: "text", text: "3" }, 1);
    m.flush();
    expect(m.lines.every((l) => l.edited === true)).toBe(true);
  });

  it("never adds the edited note to a block from Run", () => {
    const m = model();
    const block = m.beginBlock("Run · fresh Python · a.py", "fresh");
    m.flush();
    m.setBlockEdited(block, true);
    expect(m.lines[0]?.text).toBe("Run · fresh Python · a.py");
  });

  it("forgets blocks when the output is cleared", () => {
    const m = model();
    const block = m.beginBlock(CELL, "console");
    m.setBlockEdited(block, true);
    m.clear();
    m.append("stdout", "loose\n");
    m.flush();
    expect(m.lines.map((l) => [l.block, l.edited])).toEqual([[undefined, undefined]]);
    expect(m.beginBlock(CELL, "console")).toBeGreaterThan(block);
  });
});
