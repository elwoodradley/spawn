import { describe, expect, it } from "vitest";

import type { CellStatus } from "./cellState";
import { cellSentences, CONSOLE_NOT_RUNNING, summaryLines } from "./inspectState";

const started = new Date(2026, 0, 5, 14, 2).getTime() / 1000;
const info = {
  started,
  execCount: 5,
  python: "3.12.4",
  executable: "/proj/.venv/bin/python",
  cwd: "/proj",
};
const cell = (line: number, state: CellStatus["state"]) => ({
  line,
  status: { state, at: state === "notRun" ? null : 1, seq: state === "notRun" ? null : 1 },
});

describe("Inspect state", () => {
  it("says so when no console is running", () => {
    expect(
      summaryLines({ info: null, runs: { runs: 0, files: [] }, fileName: null, cells: [] }),
    ).toEqual([CONSOLE_NOT_RUNNING]);
  });

  it("names the Python, the start time, what ran and the working folder", () => {
    expect(
      summaryLines({
        info,
        runs: { runs: 5, files: ["/proj/train.py", "/proj/utils.py"] },
        fileName: null,
        cells: [],
      }),
    ).toEqual([
      "Python 3.12.4 (/proj/.venv/bin/python)",
      "Started at 14:02. Code has run in it 5 times, from train.py and utils.py.",
      "Working folder: /proj",
    ]);
  });

  it("says when nothing has run, and counts a single run in words", () => {
    const none = summaryLines({
      info: { ...info, execCount: 0 },
      runs: { runs: 0, files: [] },
      fileName: null,
      cells: [],
    });
    expect(none[1]).toBe("Started at 14:02. Nothing has run in it yet.");
    const one = summaryLines({
      info: { ...info, execCount: 1 },
      runs: { runs: 1, files: ["C:\\proj\\a.py"] },
      fileName: null,
      cells: [],
    });
    expect(one[1]).toBe("Started at 14:02. Code has run in it once, from a.py.");
  });

  it("lists the cells that were edited or ran before a cell above", () => {
    expect(
      cellSentences("train.py", [
        cell(1, "ran"),
        cell(12, "edited"),
        cell(20, "outOfOrder"),
        cell(30, "notRun"),
      ]),
    ).toEqual([
      "In train.py, the cell at line 12 has been edited since it ran.",
      "In train.py, the cell at line 20 ran before the cell above it was last run.",
    ]);
    expect(
      cellSentences("train.py", [cell(3, "edited"), cell(9, "edited"), cell(20, "outOfOrder")])[0],
    ).toBe("In train.py, the cells at lines 3 and 9 have been edited since they ran.");
  });

  it("says when there is nothing to note, without calling any result wrong", () => {
    expect(cellSentences("train.py", [cell(1, "ran"), cell(5, "failed")])).toEqual([
      "In train.py, no cell has been edited since it ran, and none ran before a cell above it.",
    ]);
    expect(cellSentences("train.py", [cell(1, "notRun")])).toEqual([
      "No cell of train.py has run in this console.",
    ]);
    const all = cellSentences("train.py", [cell(1, "outOfOrder"), cell(2, "edited")]).join(" ");
    expect(all).not.toMatch(/wrong|incorrect|invalid|stale|out of date/i);
  });
});
