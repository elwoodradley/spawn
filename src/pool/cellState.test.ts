import { describe, expect, it } from "vitest";

import { parseCells } from "../editor/cells";
import {
  cellStates,
  clock,
  consoleReset,
  consoleState,
  consoleStateText,
  emptyLog,
  execDoc,
  execBlock,
  execDone,
  execSent,
  isEdited,
  mapPositions,
  markerText,
  markerTitle,
  MAX_RECORDS,
  runSummary,
  type ExecLog,
} from "./cellState";

const FILE = "/proj/train.py";
const SOURCE = [
  "import math",
  "# %% load",
  "x = 1",
  "# %% use",
  "y = x + 1",
  "# %% show",
  "y",
].join("\n");
const at = (hour: number, minute: number) => new Date(2026, 0, 5, hour, minute).getTime();

/** Send cell `index` of `text` to the console, as the commands do. */
function send(log: ExecLog, text: string, index: number, file = FILE) {
  const doc = execDoc(text);
  const cell = parseCells(doc)[index];
  if (!cell) throw new Error(`no cell ${index}`);
  const code = doc.sliceString(
    cell.markerLine === null ? cell.from : doc.line(cell.fromLine).to + 1,
    cell.to,
  );
  return execSent(log, {
    file,
    scope: "cell",
    from: cell.from,
    to: cell.to,
    wholeLines: false,
    text: code,
    at: at(14, 0),
    block: null,
  });
}

/** Run cell `index` to the end. */
function run(log: ExecLog, text: string, index: number, ok = true, when = at(14, 2)): ExecLog {
  const sent = send(log, text, index);
  return execDone(sent.log, sent.seq, ok, when);
}

function states(log: ExecLog, text: string, file = FILE): string[] {
  const doc = execDoc(text);
  return cellStates(log, file, doc, parseCells(doc)).map((s) => s.state);
}

/** Replace `[from, to)` with `insert` and carry the log through the edit. */
function edit(log: ExecLog, text: string, from: number, to: number, insert: string) {
  const mapped = mapPositions(log, FILE, (pos, assoc) => {
    if (pos < from || (pos === from && assoc < 0)) return pos;
    if (pos > to || (pos === to && assoc > 0)) return pos - (to - from) + insert.length;
    return assoc < 0 ? from : from + insert.length;
  });
  return { log: mapped, text: text.slice(0, from) + insert + text.slice(to) };
}

describe("cell states", () => {
  it("starts with every cell not run", () => {
    expect(states(emptyLog(), SOURCE)).toEqual(["notRun", "notRun", "notRun", "notRun"]);
  });

  it("is running once sent, then ran or failed when the console is done", () => {
    const sent = send(emptyLog(), SOURCE, 1);
    expect(states(sent.log, SOURCE)[1]).toBe("running");
    expect(states(execDone(sent.log, sent.seq, true, at(14, 2)), SOURCE)[1]).toBe("ran");
    expect(states(execDone(sent.log, sent.seq, false, at(14, 2)), SOURCE)[1]).toBe("failed");
  });

  it("is edited when the cell's text differs from the text that ran", () => {
    const log = run(emptyLog(), SOURCE, 1);
    const pos = SOURCE.indexOf("x = 1") + 4;
    const changed = edit(log, SOURCE, pos, pos + 1, "2");
    expect(states(changed.log, changed.text)).toEqual(["notRun", "edited", "notRun", "notRun"]);
    // Putting the text back makes it the code that ran again.
    const back = edit(changed.log, changed.text, pos, pos + 1, "1");
    expect(states(back.log, back.text)[1]).toBe("ran");
  });

  it("does not call a blank line added at the end of a cell an edit", () => {
    const log = run(emptyLog(), SOURCE, 1);
    const pos = SOURCE.indexOf("x = 1") + 5;
    const changed = edit(log, SOURCE, pos, pos, "\n");
    expect(states(changed.log, changed.text)[1]).toBe("ran");
  });

  it("keeps a result with its cell when lines are added above it", () => {
    const log = run(emptyLog(), SOURCE, 2);
    const changed = edit(log, SOURCE, 0, 0, "# %% new\nz = 0\n");
    // The new marker takes the import line with it; "use" is still the third cell.
    expect(parseCells(changed.text).length).toBe(4);
    expect(states(changed.log, changed.text)).toEqual(["notRun", "notRun", "ran", "notRun"]);
    const moved = edit(log, SOURCE, 0, 0, "# %% new\nz = 0\n# %% imports\n");
    expect(states(moved.log, moved.text)).toEqual(["notRun", "notRun", "notRun", "ran", "notRun"]);
  });

  it("forgets a result whose cell was deleted, and does not give it to a neighbour", () => {
    let log = run(emptyLog(), SOURCE, 1);
    log = run(log, SOURCE, 2);
    const from = SOURCE.indexOf("# %% use");
    const to = SOURCE.indexOf("# %% show");
    const changed = edit(log, SOURCE, from, to, "");
    expect(states(changed.log, changed.text)).toEqual(["notRun", "ran", "notRun"]);
  });

  it("notes a cell that ran before a cell above it was last run", () => {
    let log = run(emptyLog(), SOURCE, 1);
    log = run(log, SOURCE, 2);
    expect(states(log, SOURCE)).toEqual(["notRun", "ran", "ran", "notRun"]);
    log = run(log, SOURCE, 1);
    expect(states(log, SOURCE)).toEqual(["notRun", "ran", "outOfOrder", "notRun"]);
    // Running it again puts the order right.
    log = run(log, SOURCE, 2);
    expect(states(log, SOURCE)).toEqual(["notRun", "ran", "ran", "notRun"]);
  });

  it("keeps cells apart by file", () => {
    const log = run(emptyLog(), SOURCE, 1);
    expect(states(log, SOURCE, "/proj/other.py")[1]).toBe("notRun");
  });

  it("is not run again once the console has lost its variables", () => {
    let log = run(emptyLog(), SOURCE, 1);
    const sent = send(log, SOURCE, 2);
    log = consoleReset(sent.log);
    expect(states(log, SOURCE)).toEqual(["notRun", "notRun", "notRun", "notRun"]);
    log = run(log, SOURCE, 2);
    expect(states(log, SOURCE)).toEqual(["notRun", "notRun", "ran", "notRun"]);
  });

  it("keeps a bounded number of records", () => {
    let log = emptyLog();
    for (let i = 0; i < MAX_RECORDS + 20; i++) log = run(log, SOURCE, 1);
    expect(log.records.length).toBe(MAX_RECORDS);
    expect(states(log, SOURCE)[1]).toBe("ran");
  });
});

describe("edited results", () => {
  const record = (log: ExecLog) => {
    const last = log.records[log.records.length - 1];
    if (!last) throw new Error("no record");
    return last;
  };
  const edited = (log: ExecLog, text: string) => {
    const doc = execDoc(text);
    return isEdited(record(log), doc, parseCells(doc));
  };

  it("compares a line that ran on its own with the whole line now", () => {
    const from = SOURCE.indexOf("y = x + 1");
    const { log } = execSent(emptyLog(), {
      file: FILE,
      scope: "selection",
      from,
      to: from + 9,
      wholeLines: true,
      text: "y = x + 1",
      at: at(14, 0),
      block: 1,
    });
    expect(edited(log, SOURCE)).toBe(false);
    const typed = edit(log, SOURCE, from + 9, from + 9, "0");
    expect(edited(typed.log, typed.text)).toBe(true);
    const above = edit(log, SOURCE, 0, 0, "# a comment\n");
    expect(edited(above.log, above.text)).toBe(false);
  });

  it("compares a selection with exactly what was selected", () => {
    const from = SOURCE.indexOf("x + 1");
    const { log } = execSent(emptyLog(), {
      file: FILE,
      scope: "selection",
      from,
      to: from + 5,
      wholeLines: false,
      text: "x + 1",
      at: at(14, 0),
      block: 1,
    });
    const before = edit(log, SOURCE, from - 4, from - 3, "w");
    expect(edited(before.log, before.text)).toBe(false);
    const inside = edit(log, SOURCE, from + 4, from + 5, "2");
    expect(edited(inside.log, inside.text)).toBe(true);
    const removed = edit(log, SOURCE, from - 4, from + 5, "");
    expect(edited(removed.log, removed.text)).toBe(true);
  });

  it("compares a whole file with the whole file", () => {
    const { log } = execSent(emptyLog(), {
      file: FILE,
      scope: "file",
      from: 0,
      to: SOURCE.length,
      wholeLines: false,
      text: SOURCE,
      at: at(14, 0),
      block: 1,
    });
    expect(edited(log, SOURCE)).toBe(false);
    expect(edited(log, `${SOURCE}\nprint(y)`)).toBe(true);
  });
});

describe("the block a result is shown in", () => {
  it("is attached once the Output tab has begun it", () => {
    const sent = send(emptyLog(), SOURCE, 1);
    expect(sent.log.records[0]?.block).toBeNull();
    expect(execBlock(sent.log, sent.seq, 4).records[0]?.block).toBe(4);
  });
});

describe("what the marker line shows", () => {
  const status = (state: Parameters<typeof markerText>[0]["state"]) => ({
    state,
    at: at(14, 2),
    seq: 3,
  });

  it("uses the words of the state table", () => {
    expect(markerText({ state: "notRun", at: null, seq: null })).toBe("▶ run");
    expect(markerText(status("running"))).toBe("running…");
    expect(markerText(status("ran"))).toBe("▶ run · ran 14:02");
    expect(markerText(status("failed"))).toBe("▶ run · error 14:02");
    expect(markerText(status("edited"))).toBe("▶ run · edited since it ran");
    expect(markerText(status("outOfOrder"))).toBe("▶ run · ran before the cell above");
  });

  it("words the order note as an observation and a possibility, not a verdict", () => {
    const title = markerTitle(status("outOfOrder"));
    expect(title).toContain("before the cell above was last run");
    expect(title).toContain("may depend");
    expect(title).not.toMatch(/wrong|incorrect|invalid|out of date/i);
  });

  it("pads the clock", () => {
    expect(clock(at(9, 5))).toBe("09:05");
  });
});

describe("what has run", () => {
  it("counts finished runs and names their files since the last reset", () => {
    let log = run(emptyLog(), SOURCE, 1);
    log = consoleReset(log);
    log = run(log, SOURCE, 1);
    log = run(log, SOURCE, 2);
    const other = send(log, SOURCE, 1, "/proj/other.py");
    expect(runSummary(execDone(other.log, other.seq, false, at(14, 3)))).toEqual({
      runs: 3,
      files: [FILE, "/proj/other.py"],
    });
    expect(runSummary(other.log).runs).toBe(2);
  });

  it("keeps counting after the variables are cleared, which is not a restart", () => {
    let log = run(emptyLog(), SOURCE, 1);
    log = consoleReset(log, false);
    expect(states(log, SOURCE)[1]).toBe("notRun");
    log = run(log, SOURCE, 2);
    expect(runSummary(log)).toEqual({ runs: 2, files: [FILE] });
  });
});

describe("console state", () => {
  it("maps the process status and the variable count to a state", () => {
    expect(consoleState("cold", 0)).toEqual({ kind: "off" });
    expect(consoleState("starting", 0)).toEqual({ kind: "starting" });
    expect(consoleState("idle", 0)).toEqual({ kind: "ready", variables: 0 });
    expect(consoleState("idle", 7)).toEqual({ kind: "ready", variables: 7 });
    expect(consoleState("busy", 7)).toEqual({ kind: "busy" });
    expect(consoleState("croaked", 0)).toEqual({ kind: "stopped" });
  });

  it("says how many variables a ready console holds", () => {
    expect(consoleStateText({ kind: "off" })).toBe("off");
    expect(consoleStateText({ kind: "starting" })).toBe("starting");
    expect(consoleStateText({ kind: "ready", variables: 0 })).toBe("ready, empty");
    expect(consoleStateText({ kind: "ready", variables: 1 })).toBe("ready, 1 variable");
    expect(consoleStateText({ kind: "ready", variables: 7 })).toBe("ready, 7 variables");
    expect(consoleStateText({ kind: "busy" })).toBe("busy");
    expect(consoleStateText({ kind: "stopped" })).toBe("stopped");
  });
});
