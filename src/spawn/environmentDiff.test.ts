import { describe, expect, it } from "vitest";

import { environmentDifferences } from "./environmentDiff";
import type { RunRecord } from "./runHistory";

const run = (id: number, python: string | null, cwd = "/proj"): RunRecord => ({
  id,
  startedAt: id,
  file: "train.py",
  command: "python -u train.py",
  durationMs: 10,
  outcome: "ok",
  series: [],
  launch: python === null ? undefined : { path: "/proj/train.py", python, cwd, args: ["-u"] },
});

describe("environmentDifferences", () => {
  it("says nothing when both runs used the same Python and folder", () => {
    expect(environmentDifferences(run(1, "/venv/bin/python"), run(2, "/venv/bin/python"))).toEqual(
      [],
    );
  });

  it("names both Pythons when they differ", () => {
    expect(environmentDifferences(run(1, "/usr/bin/python3"), run(2, "/venv/bin/python"))).toEqual([
      "These runs used different Pythons: /usr/bin/python3 and /venv/bin/python. Installed packages can differ between them.",
    ]);
  });

  it("names both folders when they differ", () => {
    expect(environmentDifferences(run(1, "py", "/proj"), run(2, "py", "/proj/src"))).toEqual([
      'These runs ran in different folders: /proj and /proj/src. A file opened by name, such as open("data.csv"), is looked for in that folder.',
    ]);
  });

  it("reports both differences, Python first", () => {
    const out = environmentDifferences(run(1, "a", "/x"), run(2, "b", "/y"));
    expect(out).toHaveLength(2);
    expect(out[0]).toContain("different Pythons");
    expect(out[1]).toContain("different folders");
  });

  it("reads the Python and folder from the code snapshot of older records", () => {
    const old: RunRecord = {
      ...run(1, null),
      snapshot: { path: "/proj/train.py", code: "", python: "/old/python", cwd: "/proj", args: [] },
    };
    expect(environmentDifferences(old, run(2, "/venv/bin/python"))[0]).toContain(
      "/old/python and /venv/bin/python",
    );
  });

  it("says what is not known when a run did not record how it was started", () => {
    expect(environmentDifferences(run(1, null), run(2, "py"))).toEqual([
      "Run #1 did not record its Python or folder, so SPAWN cannot tell whether they changed.",
    ]);
  });
});
