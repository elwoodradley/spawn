/**
 * Check 4: run the project's tests, if it has any.
 *
 * `tests.py`, `test_*.py`, `*_test.py` or a `tests/` folder at the project
 * root count. pytest runs them when the interpreter can import it, else
 * `python -m unittest discover`. A `testCommand` in `.spawn/project.json`
 * replaces both. The summary line is parsed into "12 tests passed",
 * "2 tests passed, 3 skipped" or "2 of 12 tests failed"; a skipped test is
 * never counted as a pass, and a run where nothing ran is a warning. The raw
 * output goes in the details block.
 */
import type { CheckItem } from "./model";
import { plural } from "./model";

export interface TestTargets {
  /** Root-level test files, by name. */
  files: string[];
  hasTestsDir: boolean;
}

export interface TestCommand {
  program: string;
  args: string[];
  /** Shown to the student. */
  label: string;
  runner: "pytest" | "unittest" | "custom";
}

export interface TestSummary {
  passed: number;
  failed: number;
  errors: number;
  skipped: number;
  /** Failed as its `xfail` / `expectedFailure` mark said it would. */
  xfailed: number;
  /** Passed although it was marked as an expected failure. */
  xpassed: number;
  /** Every test the runner counted: passed, failed, errors, skipped, xfailed, xpassed. */
  total: number;
  /** How many of `errors` are test files that could not be imported at all. */
  collectionErrors: number;
}

const TEST_FILE = /^(tests\.py|test_.*\.py|.*_test\.py)$/i;

export function findTestTargets(
  entries: ReadonlyArray<{ name: string; isDirectory: boolean }>,
): TestTargets {
  const files = entries.filter((e) => !e.isDirectory && TEST_FILE.test(e.name)).map((e) => e.name);
  const hasTestsDir = entries.some((e) => e.isDirectory && e.name.toLowerCase() === "tests");
  return { files, hasTestsDir };
}

export function hasTests(targets: TestTargets): boolean {
  return targets.files.length > 0 || targets.hasTestsDir;
}

export function buildTestCommand(input: {
  python: string;
  targets: TestTargets;
  hasPytest: boolean;
  custom: readonly string[] | null;
}): TestCommand | null {
  const [head, ...rest] = input.custom ?? [];
  if (head)
    return { program: head, args: rest, label: [head, ...rest].join(" "), runner: "custom" };
  if (!hasTests(input.targets)) return null;
  if (input.hasPytest) {
    return {
      program: input.python,
      args: ["-m", "pytest", "-q", "--color=no"],
      label: "python -m pytest -q",
      runner: "pytest",
    };
  }
  // unittest's discover pattern must be one glob; `*test*.py` catches
  // tests.py, test_x.py and x_test.py. A bare tests/ folder needs -s.
  const args = ["-m", "unittest", "discover", "-p", "*test*.py"];
  if (input.targets.files.length === 0 && input.targets.hasTestsDir) {
    // No `-t .`: it makes unittest import the folder as a package, which
    // fails ("Start directory is not importable") for an ordinary tests/
    // folder with no __init__.py. Run from the project folder, plain -s
    // finds the tests and they can still import the code beside them.
    args.push("-s", "tests");
  }
  return { program: input.python, args, label: `python ${args.join(" ")}`, runner: "unittest" };
}

/** pytest and unittest both exit with this when no test was collected. */
const NO_TESTS_EXIT = 5;

/** pytest's `1 failed, 3 passed in 0.2s` or unittest's `Ran 4 tests` + `OK`/`FAILED (...)`. */
export function parseTestSummary(output: string): TestSummary | null {
  const text = output.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g"), "");
  // `-q` (what the check runs) prints the line bare; without it, inside `===`.
  const pytest = /^=* ?((?:\d+ [a-z]+|no tests ran)(?:, \d+ [a-z]+)*) in [\d.]+s\b/m.exec(
    text,
  )?.[1];
  if (pytest) {
    const count = (word: string) =>
      Number(new RegExp(`(?:^|, )(\\d+) ${word}`).exec(pytest)?.[1] ?? 0);
    const passed = count("passed");
    const failed = count("failed");
    const errors = count("errors?");
    const skipped = count("skipped");
    const xfailed = count("xfailed");
    const xpassed = count("xpassed");
    // Warnings, deselected and rerun are not tests that ran or were skipped.
    const total = passed + failed + errors + skipped + xfailed + xpassed;
    const collectionErrors = /^ERROR collecting |Interrupted: \d+ errors? during collection/m.test(
      text,
    )
      ? errors
      : 0;
    return { passed, failed, errors, skipped, xfailed, xpassed, total, collectionErrors };
  }
  const ran = /^Ran (\d+) tests? in/m.exec(text);
  if (ran) {
    const total = Number(ran[1]);
    // The result line: `OK (skipped=1)` or `FAILED (failures=1, errors=1)`.
    const result = /^(?:OK|FAILED)\b.*$/m.exec(text)?.[0] ?? "";
    const count = (word: string) =>
      Number(new RegExp(`[(,] ?${word}=(\\d+)`).exec(result)?.[1] ?? 0);
    const failed = count("failures");
    const errors = count("errors");
    const skipped = count("skipped");
    const xfailed = count("expected failures");
    const xpassed = count("unexpected successes");
    const passed = Math.max(0, total - failed - errors - skipped - xfailed - xpassed);
    // unittest counts a test file it could not import as one test with an error.
    const collectionErrors = Math.min(
      errors,
      (text.match(/^ImportError: Failed to import test module: /gm) ?? []).length,
    );
    return { passed, failed, errors, skipped, xfailed, xpassed, total, collectionErrors };
  }
  return null;
}

/** "3 skipped", "1 failed as expected (xfail)": everything that is not a pass or a failure. */
function asideParts(s: TestSummary): string[] {
  const parts: string[] = [];
  if (s.skipped > 0) parts.push(`${s.skipped} skipped`);
  if (s.xfailed > 0) parts.push(`${s.xfailed} failed as expected (xfail)`);
  if (s.xpassed > 0) parts.push(`${s.xpassed} passed unexpectedly (xpass)`);
  return parts;
}

/** "2 tests passed, 3 skipped". Skipped tests are never counted as passes. */
export function passedTitle(s: TestSummary): string {
  return [`${plural(s.passed, "test")} passed`, ...asideParts(s)].join(", ");
}

/** "1 of 5 tests failed, 1 had an error, 2 passed, 1 skipped". */
export function failedTitle(s: TestSummary): string {
  const hadErrors = `had ${s.errors === 1 ? "an error" : "errors"}`;
  const head =
    s.failed > 0
      ? `${s.failed} of ${plural(s.total, "test")} failed`
      : `${s.errors} of ${plural(s.total, "test")} ${hadErrors}`;
  const parts = [head];
  if (s.failed > 0 && s.errors > 0) parts.push(`${s.errors} ${hadErrors}`);
  const aside = asideParts(s);
  // "2 of 12 tests failed" already says ten passed; spell it out only when
  // errors or skips make the arithmetic less obvious.
  if (s.passed > 0 && (parts.length > 1 || aside.length > 0)) parts.push(`${s.passed} passed`);
  return [...parts, ...aside].join(", ");
}

/** Why "no tests were found" can happen although test files exist. */
function noneFound(command: TestCommand): string {
  const base = `${command.label} matched files by name but found no test cases in them.`;
  // unittest only sees TestCase classes; plain `def test_...` functions need pytest.
  return command.runner === "unittest"
    ? `${base} Tests written as plain test_ functions need pytest, which is not installed for this Python.`
    : base;
}

export function testsItem(input: {
  command: TestCommand | null;
  code: number | null;
  output: string;
  timedOut?: boolean;
  startFailure?: string | null;
}): CheckItem {
  const { command } = input;
  if (!command) {
    return {
      id: "tests",
      state: "skip",
      title: "Tests: this project has no test files, so there is nothing to run",
    };
  }
  const detail = input.output.trim().length > 0 ? input.output : undefined;
  const item = (state: CheckItem["state"], title: string, hint: string): CheckItem => ({
    id: "tests",
    state,
    title,
    hint,
    detail,
  });
  if (input.startFailure) {
    return item(
      "fail",
      `Tests could not start: ${input.startFailure}`,
      `Command: ${command.label}`,
    );
  }
  if (input.timedOut) {
    return item(
      "warn",
      "Tests were still running after the time limit and were stopped",
      `Command: ${command.label}`,
    );
  }
  // unittest could not import the tests/ folder at all, so no test ran: the
  // tests are not wrong, they just need a runner this Python does not have.
  if (command.runner === "unittest" && /Start directory is not importable/.test(input.output)) {
    return item(
      "warn",
      "The tests could not be started. They are probably written for pytest, which is not installed for this Python.",
      `Command: ${command.label}`,
    );
  }
  const summary = parseTestSummary(input.output);
  const broken = summary ? summary.failed + summary.errors : 0;
  // The runner, or a test file's `import pytest`, needs a pytest this Python
  // does not have. Those tests never ran, and nothing is wrong with them.
  if (
    input.code !== 0 &&
    /No module named '?pytest'?/.test(input.output) &&
    (!summary || (summary.failed === 0 && summary.errors === summary.collectionErrors))
  ) {
    const ran = summary ? summary.total - summary.errors : 0;
    return item(
      "warn",
      ran === 0 || !summary
        ? "No tests ran: pytest is not installed for this Python"
        : `Some tests did not run: pytest is not installed for this Python (${passedTitle(summary)})`,
      `Command: ${command.label}. Install pytest for the selected Python Interpreter, then check again.`,
    );
  }
  if (input.code === 0 && (!summary || broken === 0)) {
    if (!summary) return item("pass", "Tests passed", `Command: ${command.label}`);
    if (summary.total === 0) return item("warn", "No tests were found to run", noneFound(command));
    if (summary.passed === 0 && summary.skipped === summary.total) {
      return item(
        "warn",
        `No tests ran: ${summary.skipped} ${summary.skipped === 1 ? "was" : "were"} skipped`,
        `Command: ${command.label}. A skipped test checks nothing; open the details to see why each was skipped.`,
      );
    }
    // Nothing failed, but nothing passed either (only expected failures, say).
    return item(
      summary.passed === 0 ? "warn" : "pass",
      passedTitle(summary),
      `Command: ${command.label}`,
    );
  }
  // A test file could not be imported, so its tests never ran. That is not
  // "1 of 1 test failed": no test got as far as checking anything.
  if (
    summary &&
    summary.collectionErrors > 0 &&
    summary.failed === 0 &&
    summary.errors === summary.collectionErrors
  ) {
    const n = summary.collectionErrors;
    const ran = summary.total - summary.errors;
    return item(
      "fail",
      `The tests could not be loaded: ${plural(n, "error")} while importing the test files` +
        (ran > 0 ? ` (${passedTitle(summary)})` : ""),
      `Command: ${command.label}. ${ran > 0 ? "The tests in those files did not run" : "No test ran"}; open the details to see the import error.`,
    );
  }
  if (summary && broken > 0) {
    return item(
      "fail",
      failedTitle(summary),
      `Command: ${command.label}. Open the details to see which ones.`,
    );
  }
  // Both runners exit 5 when nothing was collected: files matched the test
  // naming but held no test cases. Worth a look, not a failure.
  if (input.code === NO_TESTS_EXIT && command.runner !== "custom") {
    return item("warn", "No tests were found to run", noneFound(command));
  }
  // The runner reported failure although no test failed (an unexpected pass
  // under unittest, a usage error): give the exit code and what was counted.
  const counted = summary && summary.total > 0 ? `: ${passedTitle(summary)}` : "";
  return item(
    "fail",
    input.code === null
      ? "Tests were stopped before they finished"
      : `Tests failed (exit code ${input.code})${counted}`,
    `Command: ${command.label}. Open the details to see the output.`,
  );
}
