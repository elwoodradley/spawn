/**
 * Regression tests for what the Tests check reports, using summary lines as
 * pytest and unittest really print them. A skipped test is never a pass.
 */
import { describe, expect, it } from "vitest";

import { parseTestSummary, testsItem, type TestCommand } from "./tests";

const pytest: TestCommand = {
  program: "p",
  args: [],
  label: "python -m pytest -q",
  runner: "pytest",
};
const unittest: TestCommand = {
  program: "p",
  args: [],
  label: "python -m unittest discover -p *test*.py",
  runner: "unittest",
};

const unittestOutput = (progress: string, ran: number, result: string) =>
  [
    progress,
    "----------------------------------------------------------------------",
    `Ran ${ran} test${ran === 1 ? "" : "s"} in 0.001s`,
    "",
    result,
    "",
  ].join("\n");

describe("mixed passes and skips", () => {
  it("pytest: 2 passed, 3 skipped is not 5 passes", () => {
    const output =
      "..sss                                                                    [100%]\n2 passed, 3 skipped in 0.02s\n";
    expect(parseTestSummary(output)).toMatchObject({ passed: 2, skipped: 3, total: 5 });
    const item = testsItem({ command: pytest, code: 0, output });
    expect(item.state).toBe("pass");
    expect(item.title).toBe("2 tests passed, 3 skipped");
  });

  it("unittest: OK (skipped=3) after Ran 5 tests is 2 passes", () => {
    const output = unittestOutput("..sss", 5, "OK (skipped=3)");
    expect(parseTestSummary(output)).toMatchObject({ passed: 2, skipped: 3, total: 5 });
    const item = testsItem({ command: unittest, code: 0, output });
    expect(item.state).toBe("pass");
    expect(item.title).toBe("2 tests passed, 3 skipped");
  });

  it("keeps expected failures and unexpected passes apart from passes", () => {
    const output = "1 passed, 1 skipped, 2 xfailed, 1 xpassed in 0.05s\n";
    expect(parseTestSummary(output)).toEqual({
      passed: 1,
      failed: 0,
      errors: 0,
      skipped: 1,
      xfailed: 2,
      xpassed: 1,
      total: 5,
      collectionErrors: 0,
    });
    expect(testsItem({ command: pytest, code: 0, output }).title).toBe(
      "1 test passed, 1 skipped, 2 failed as expected (xfail), 1 passed unexpectedly (xpass)",
    );
    const ut = unittestOutput("x.u", 3, "OK (expected failures=1, unexpected successes=1)");
    expect(parseTestSummary(ut)).toMatchObject({ passed: 1, xfailed: 1, xpassed: 1, total: 3 });
  });

  it("does not count pytest's warnings or deselected tests as tests", () => {
    const summary = parseTestSummary("3 passed, 2 deselected, 1 warning in 0.10s\n");
    expect(summary).toMatchObject({ passed: 3, total: 3 });
  });
});

describe("every test skipped", () => {
  it("pytest: 4 skipped is a warning that nothing ran", () => {
    const item = testsItem({ command: pytest, code: 0, output: "ssss\n4 skipped in 0.01s\n" });
    expect(item.state).toBe("warn");
    expect(item.title).toBe("No tests ran: 4 were skipped");
    expect(item.hint).toContain("A skipped test checks nothing");
  });

  it("unittest: OK (skipped=4) is the same warning", () => {
    const output = unittestOutput("ssss", 4, "OK (skipped=4)");
    const item = testsItem({ command: unittest, code: 0, output });
    expect(item.state).toBe("warn");
    expect(item.title).toBe("No tests ran: 4 were skipped");
    const one = testsItem({
      command: unittest,
      code: 0,
      output: unittestOutput("s", 1, "OK (skipped=1)"),
    });
    expect(one.title).toBe("No tests ran: 1 was skipped");
  });

  it("warns when nothing passed and the rest were expected failures", () => {
    const item = testsItem({ command: pytest, code: 0, output: "1 skipped, 2 xfailed in 0.03s\n" });
    expect(item.state).toBe("warn");
    expect(item.title).toBe("0 tests passed, 1 skipped, 2 failed as expected (xfail)");
  });
});

describe("failures and errors", () => {
  it("pytest: names failures, errors, passes and skips separately", () => {
    const output = "1 failed, 2 passed, 1 skipped, 1 error in 0.12s\n";
    expect(parseTestSummary(output)).toMatchObject({
      passed: 2,
      failed: 1,
      errors: 1,
      skipped: 1,
      total: 5,
    });
    const item = testsItem({ command: pytest, code: 1, output });
    expect(item.state).toBe("fail");
    expect(item.title).toBe("1 of 5 tests failed, 1 had an error, 2 passed, 1 skipped");
  });

  it("unittest: FAILED (failures=1, errors=2, skipped=1)", () => {
    const output = unittestOutput("FEE.s.", 6, "FAILED (failures=1, errors=2, skipped=1)");
    expect(parseTestSummary(output)).toMatchObject({
      passed: 2,
      failed: 1,
      errors: 2,
      skipped: 1,
      total: 6,
    });
    expect(testsItem({ command: unittest, code: 1, output }).title).toBe(
      "1 of 6 tests failed, 2 had errors, 2 passed, 1 skipped",
    );
  });

  it("says error, not failed, when only errors happened", () => {
    const output = "3 passed, 2 errors in 0.08s\n";
    expect(testsItem({ command: pytest, code: 1, output }).title).toBe("2 of 5 tests had errors");
  });

  it("reads counts from unittest's result line, not from text a test printed", () => {
    const output = `errors=7 while loading config\n${unittestOutput("..", 2, "OK")}`;
    expect(parseTestSummary(output)).toMatchObject({ passed: 2, errors: 0, total: 2 });
  });

  it("does not say 0 tests failed when the runner fails without a failing test", () => {
    const output = unittestOutput(".u", 2, "FAILED (unexpected successes=1)");
    const item = testsItem({ command: unittest, code: 1, output });
    expect(item.state).toBe("fail");
    expect(item.title).toBe(
      "Tests failed (exit code 1): 1 test passed, 1 passed unexpectedly (xpass)",
    );
  });
});

describe("collection failure", () => {
  it("pytest: an import error while collecting is not a failed test", () => {
    const output = [
      "==================================== ERRORS ====================================",
      "_______________________ ERROR collecting test_stats.py ________________________",
      "ImportError while importing test module '/hw/test_stats.py'.",
      "E   ModuleNotFoundError: No module named 'stats'",
      "=========================== short test summary info ============================",
      "ERROR test_stats.py",
      "!!!!!!!!!!!!!!!!!!!! Interrupted: 1 error during collection !!!!!!!!!!!!!!!!!!!!",
      "1 error in 0.05s",
    ].join("\n");
    expect(parseTestSummary(output)).toMatchObject({ errors: 1, collectionErrors: 1, total: 1 });
    const item = testsItem({ command: pytest, code: 2, output });
    expect(item.state).toBe("fail");
    expect(item.title).toBe(
      "The tests could not be loaded: 1 error while importing the test files",
    );
    expect(item.hint).toContain("No test ran");
  });

  it("unittest: a module that fails to import, beside tests that passed", () => {
    const output = [
      "..E",
      "======================================================================",
      "ERROR: test_stats (unittest.loader._FailedTest.test_stats)",
      "----------------------------------------------------------------------",
      "ImportError: Failed to import test module: test_stats",
      "Traceback (most recent call last):",
      "ModuleNotFoundError: No module named 'stats'",
      "",
      unittestOutput("", 3, "FAILED (errors=1)"),
    ].join("\n");
    const item = testsItem({ command: unittest, code: 1, output });
    expect(item.state).toBe("fail");
    expect(item.title).toBe(
      "The tests could not be loaded: 1 error while importing the test files (2 tests passed)",
    );
    expect(item.hint).toContain("The tests in those files did not run");
  });
});

describe("no tests", () => {
  it("pytest: no tests ran, exit code 5", () => {
    const item = testsItem({ command: pytest, code: 5, output: "\nno tests ran in 0.01s\n" });
    expect(item.state).toBe("warn");
    expect(item.title).toBe("No tests were found to run");
  });

  it("pytest: everything deselected is also nothing run", () => {
    const item = testsItem({ command: pytest, code: 5, output: "3 deselected in 0.01s\n" });
    expect(item.state).toBe("warn");
    expect(item.title).toBe("No tests were found to run");
  });

  it("unittest: Ran 0 tests, on old (OK, exit 0) and new (NO TESTS RAN, exit 5) Pythons", () => {
    for (const [code, result] of [
      [0, "OK"],
      [5, "NO TESTS RAN"],
    ] as const) {
      const item = testsItem({ command: unittest, code, output: unittestOutput("", 0, result) });
      expect(item.state, result).toBe("warn");
      expect(item.title, result).toBe("No tests were found to run");
      expect(item.hint, result).toContain("plain test_ functions need pytest");
    }
  });
});

describe("missing pytest", () => {
  it("a command that asks for pytest where it is not installed", () => {
    const custom: TestCommand = { ...pytest, runner: "custom" };
    const item = testsItem({
      command: custom,
      code: 1,
      output: "/usr/bin/python3: No module named pytest\n",
    });
    expect(item.state).toBe("warn");
    expect(item.title).toBe("No tests ran: pytest is not installed for this Python");
    expect(item.hint).toContain("Install pytest for the selected Python Interpreter");
  });

  it("unittest loading a test file that imports pytest", () => {
    const output = [
      "E",
      "======================================================================",
      "ERROR: test_calc (unittest.loader._FailedTest.test_calc)",
      "----------------------------------------------------------------------",
      "ImportError: Failed to import test module: test_calc",
      "Traceback (most recent call last):",
      '  File "/hw/test_calc.py", line 1, in <module>',
      "    import pytest",
      "ModuleNotFoundError: No module named 'pytest'",
      "",
      unittestOutput("", 1, "FAILED (errors=1)"),
    ].join("\n");
    const item = testsItem({ command: unittest, code: 1, output });
    expect(item.state).toBe("warn");
    expect(item.title).toBe("No tests ran: pytest is not installed for this Python");
  });

  it("a runner that cannot be started at all", () => {
    const item = testsItem({
      command: pytest,
      code: null,
      output: "",
      startFailure: "No such file or directory (os error 2)",
    });
    expect(item.state).toBe("fail");
    expect(item.title).toBe("Tests could not start: No such file or directory (os error 2)");
  });
});
