import { describe, expect, it } from "vitest";

import type { DatasetHealth } from "../pool/protocol";
import {
  checkedCaption,
  clockTime,
  GUESS,
  NO_TARGET,
  targetCaption,
  targetChoice,
  targetOptions,
  targetValue,
} from "./describe";

const at = new Date(2026, 0, 5, 9, 3, 7).getTime();

const health = (target?: DatasetHealth["target"]): DatasetHealth => ({
  kind: "dataframe",
  rows: 400,
  cols: 3,
  sampled: 400,
  partial: false,
  findings: [],
  columns: [
    { name: "age", dtype: "float64", missing: 0, unique: 70 },
    { name: "none", dtype: "float64", missing: 0, unique: 398 },
    { name: "survived", dtype: "int64", missing: 0, unique: 2 },
  ],
  ...(target ? { target } : {}),
});

describe("checkedCaption", () => {
  it("says when the report was made and which cell ran before it", () => {
    expect(clockTime(at)).toBe("09:03:07");
    expect(checkedCaption({ at, file: "/hw1/train.py", line: 12, scope: "cell" }, null)).toBe(
      "Checked at 09:03:07, after the cell at line 12 of train.py ran. Later changes are not in this report until you check again.",
    );
    expect(checkedCaption({ at, file: "C:\\hw\\a.py", line: 1, scope: "file" }, null)).toContain(
      "after a.py ran",
    );
    expect(checkedCaption({ at, file: "/x/a.py", line: 4, scope: "selection" }, null)).toContain(
      "after the selection at line 4 of a.py ran",
    );
    expect(checkedCaption({ at, file: null, line: 1, scope: "expression" }, null)).toContain(
      "after an expression ran in the Interactive Console",
    );
  });

  it("says a recheck is the student's own and shows the current values", () => {
    expect(
      checkedCaption({ at, file: "/hw1/train.py", line: 12, scope: "cell" }, at + 60_000),
    ).toBe("Checked again at 09:04:07, at your request: this is the variable as it is now.");
  });

  it("says nothing when it does not know", () => {
    expect(checkedCaption(undefined, null)).toBeNull();
  });
});

describe("target", () => {
  it("words a guessed target as a guess with its reason", () => {
    const text = targetCaption({
      name: "survived",
      how: "name",
      why: "its name is a usual one for the column a model predicts",
    });
    expect(text).toMatch(/^Target \(a guess\): survived, because its name is a usual one/);
    expect(text).toContain("choose another column if the guess is wrong");
    expect(targetCaption({ name: "y", how: "last", why: "it is the last column" })).toMatch(
      /^Target \(a guess\): y, because it is the last column\./,
    );
  });

  it("words a choice, no target, a missing column and no guess differently", () => {
    expect(targetCaption({ name: "age", how: "chosen", why: "you chose it" })).toBe(
      "Target: age (your choice). Class balance and leakage are judged against it.",
    );
    expect(targetCaption({ name: null, how: "off", why: null })).toContain("as you chose");
    expect(
      targetCaption({ name: "gone", how: "missing", why: "there is no column called gone" }),
    ).toContain("there is no column called gone");
    expect(targetCaption({ name: null, how: "none", why: null })).toContain(
      "No column looked like a target",
    );
    expect(targetCaption(undefined)).toBeNull();
  });

  it("maps the select to what the console is asked, by position so any name works", () => {
    const h = health({ name: "survived", how: "name", why: "x" });
    expect(targetOptions(h).map((o) => o.label)).toEqual([
      "Guess for me",
      "No target",
      "age",
      "none",
      "survived",
    ]);
    expect(targetValue(h)).toBe(GUESS);
    expect(targetChoice(h, GUESS)).toBeNull();
    expect(targetChoice(h, NO_TARGET)).toBe(false);
    // A column that happens to be called "none" is still a column.
    expect(targetChoice(h, "c1")).toBe("none");
    expect(targetChoice(h, "c9")).toBeNull();
    expect(targetValue(health({ name: "none", how: "chosen", why: "you chose it" }))).toBe("c1");
    expect(targetValue(health({ name: null, how: "off", why: null }))).toBe(NO_TARGET);
    expect(targetValue(health())).toBe(GUESS);
  });
});
