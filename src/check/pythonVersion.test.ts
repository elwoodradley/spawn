import { describe, expect, it } from "vitest";

import {
  describeNeed,
  expectedPython,
  parseVersion,
  pythonVersionItem,
  requiresPythonFrom,
  satisfies,
  specFromBare,
} from "./pythonVersion";

describe("parseVersion", () => {
  it("reads plain, prefixed and pyenv-style versions", () => {
    expect(parseVersion("3.12.3")).toEqual([3, 12, 3]);
    expect(parseVersion("Python 3.9.6")).toEqual([3, 9, 6]);
    expect(parseVersion("cpython@3.11")).toEqual([3, 11]);
    expect(parseVersion("none")).toBeNull();
  });
});

describe("satisfies", () => {
  it("handles every PEP 440 operator", () => {
    expect(satisfies("3.12.3", ">=3.11")).toBe(true);
    expect(satisfies("3.9.6", ">=3.11")).toBe(false);
    expect(satisfies("3.11.0", ">3.11")).toBe(false);
    expect(satisfies("3.11.1", ">3.11")).toBe(true);
    expect(satisfies("3.11.4", "==3.11.4")).toBe(true);
    expect(satisfies("3.11.5", "==3.11.4")).toBe(false);
    expect(satisfies("3.11.5", "==3.11.*")).toBe(true);
    expect(satisfies("3.12.0", "==3.11.*")).toBe(false);
    expect(satisfies("3.11.9", "~=3.11.4")).toBe(true);
    expect(satisfies("3.12.0", "~=3.11.4")).toBe(false);
    expect(satisfies("3.12.0", "~=3.11")).toBe(true);
    expect(satisfies("4.0.0", "~=3.11")).toBe(false);
    expect(satisfies("3.10.0", "<3.11")).toBe(true);
    expect(satisfies("3.11.0", "<=3.11")).toBe(true);
    expect(satisfies("3.9.6", "!=3.9.6")).toBe(false);
    expect(satisfies("3.9.7", "!=3.9.*")).toBe(false);
  });

  it("requires every comma-separated clause", () => {
    expect(satisfies("3.11.2", ">=3.10, <3.13")).toBe(true);
    expect(satisfies("3.13.0", ">=3.10,<3.13")).toBe(false);
    expect(satisfies("3.9.0", ">=3.8, !=3.9.*")).toBe(false);
  });

  it("is null for things it cannot read", () => {
    expect(satisfies("3.11", "latest")).toBeNull();
    expect(satisfies("?", ">=3.11")).toBeNull();
    expect(satisfies("3.11", "")).toBeNull();
    expect(satisfies("3.11", "~=3")).toBeNull();
  });
});

describe("expectedPython", () => {
  it("reads requires-python from pyproject first", () => {
    const pyproject = '[project]\nname = "hw"\nrequires-python = ">=3.11"\n';
    expect(requiresPythonFrom(pyproject)).toBe(">=3.11");
    expect(expectedPython({ pyproject, pythonVersionFile: "3.9" })).toEqual({
      spec: ">=3.11",
      display: ">=3.11",
      source: "pyproject.toml",
    });
  });

  it("turns a bare .python-version into a compatible-release spec", () => {
    expect(specFromBare("3.11")).toBe("~=3.11.0");
    expect(specFromBare("3.11.4")).toBe("~=3.11.4");
    expect(specFromBare("3")).toBe("==3.*");
    expect(specFromBare(">=3.10")).toBe(">=3.10");
    expect(specFromBare("")).toBeNull();
    expect(expectedPython({ pythonVersionFile: "# pinned\n3.11\n" })).toEqual({
      spec: "~=3.11.0",
      display: "3.11",
      source: ".python-version",
    });
  });

  it("falls back to project.json and then to nothing", () => {
    expect(expectedPython({ projectJsonVersion: ">=3.10" })?.source).toBe(".spawn/project.json");
    expect(expectedPython({})).toBeNull();
  });
});

describe("pythonVersionItem", () => {
  const expectation = { spec: ">=3.11", display: ">=3.11", source: "pyproject.toml" as const };

  it("is green on a match, red on a mismatch with a hint to pick an interpreter", () => {
    const ok = pythonVersionItem(expectation, "3.12.3");
    expect(ok.state).toBe("pass");
    expect(ok.title).toBe("Python 3.12.3 matches >=3.11 (pyproject.toml)");
    const bad = pythonVersionItem(expectation, "3.9.6");
    expect(bad.state).toBe("fail");
    expect(bad.title).toBe("This project needs Python 3.11 or newer; the selected Python is 3.9.6");
    expect(bad.action?.command).toBe("metamorphosis.open");
  });

  it("is skipped without an expectation and yellow without a version", () => {
    expect(pythonVersionItem(null, "3.12.3").state).toBe("skip");
    expect(pythonVersionItem(expectation, null).state).toBe("warn");
    expect(pythonVersionItem({ ...expectation, spec: "latest" }, "3.12.3").state).toBe("warn");
  });
});

describe("requiresPythonFrom and tables", () => {
  it("ignores requires-python in a table that is not [project]", () => {
    const other = '[tool.x]\nrequires-python = ">=3.13"\n';
    expect(requiresPythonFrom(other)).toBeNull();
    expect(expectedPython({ pyproject: other, pythonVersionFile: "3.11" })?.source).toBe(
      ".python-version",
    );
    const both = [
      "[tool.x]",
      'requires-python = ">=3.13"',
      "",
      "[project] # the real one",
      'name = "hw"',
      "requires-python = '>=3.10'",
      "",
      "[tool.y]",
      'requires-python = ">=3.14"',
    ].join("\n");
    expect(requiresPythonFrom(both)).toBe(">=3.10");
    expect(requiresPythonFrom('[project.urls]\nrequires-python = ">=3.13"\n')).toBeNull();
    expect(requiresPythonFrom('[[tool.list]]\nrequires-python = ">=3.13"\n')).toBeNull();
  });

  it("still reads a file that has no table headers at all", () => {
    expect(requiresPythonFrom('requires-python = ">=3.11"\n')).toBe(">=3.11");
  });
});

describe("pythonVersionItem wording", () => {
  it("says what the project needs in plain words", () => {
    expect(describeNeed(">=3.11")).toBe("3.11 or newer");
    expect(describeNeed(">=3.10,<3.13")).toBe(">=3.10,<3.13");
    expect(describeNeed("3.11")).toBe("3.11");
    const pinned = { spec: "~=3.11.0", display: "3.11", source: ".python-version" as const };
    expect(pythonVersionItem(pinned, "3.9.6").title).toBe(
      "This project needs Python 3.11; the selected Python is 3.9.6",
    );
  });

  it("does not ask a beginner to write configuration files, or talk about interpreters' versions", () => {
    expect(pythonVersionItem(null, "3.12.3").hint).toBe(
      "Nothing to check unless your course says which Python version to use.",
    );
    const expectation = { spec: ">=3.11", display: ">=3.11", source: "pyproject.toml" as const };
    expect(pythonVersionItem(expectation, null).title).toBe(
      "Python version: SPAWN could not find out which Python version is selected",
    );
  });
});
