import { describe, expect, it } from "vitest";

import { CHECK_LIMITS, describeVerified, type CheckContext } from "./model";

const context: CheckContext = {
  file: "/hw/main.py",
  python: "/hw/.venv/bin/python",
  pythonVersion: "3.12.3",
  cwdLabel: "hw/",
  testsLabel: null,
  savedOnly: false,
};

describe("describeVerified", () => {
  it("names the saved file, the Python that ran it and the folder it ran in", () => {
    expect(describeVerified(context)).toBe(
      "Ran main.py as saved on disk with Python 3.12.3 (/hw/.venv/bin/python) in hw/.",
    );
  });

  it("says so when unsaved changes were left out", () => {
    expect(describeVerified({ ...context, savedOnly: true })).toBe(
      "Ran the last saved version of main.py with Python 3.12.3 (/hw/.venv/bin/python) in hw/.",
    );
  });

  it("adds where the tests ran when that is another folder", () => {
    expect(
      describeVerified({
        ...context,
        file: "C:\\hw\\src\\main.py",
        cwdLabel: "src/",
        testsLabel: "hw/",
      }),
    ).toBe(
      "Ran main.py as saved on disk with Python 3.12.3 (/hw/.venv/bin/python) in src/. Tests ran in hw/.",
    );
  });

  it("does not claim a run when no interpreter was selected, or invent a version", () => {
    expect(describeVerified({ ...context, python: null })).toBe(
      "No Python Interpreter was selected, so main.py was not run. Only the saved file's text was checked.",
    );
    expect(describeVerified({ ...context, pythonVersion: null })).toBe(
      "Ran main.py as saved on disk with Python (/hw/.venv/bin/python) in hw/.",
    );
  });
});

describe("CHECK_LIMITS", () => {
  it("is one sentence that says what a pass does not show", () => {
    expect(CHECK_LIMITS.match(/[.!?](\s|$)/g)).toHaveLength(1);
    expect(CHECK_LIMITS).toContain("on this computer");
    expect(CHECK_LIMITS).toContain("does not show the program is correct for other inputs");
  });
});
