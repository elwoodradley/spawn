import { describe, expect, it } from "vitest";

import { freshRunItem, plainWords } from "./freshRun";
import type { RunResult } from "./process";

/**
 * The fresh-run hint against the real error-card library. The cards' wording
 * belongs to `src/errors`, so nothing here quotes it: the hint only has to
 * come from a card instead of the `PLAIN_WORDS` fallback.
 */
const ctx = { file: "/hw/main.py", root: "/hw", cwd: "/hw", timeoutSeconds: 120 };
const failed = (stderr: string): RunResult => ({
  stdout: "",
  stderr,
  code: 1,
  timedOut: false,
  cancelled: false,
  startFailure: null,
});
const traceback = (error: string) =>
  [
    "Traceback (most recent call last):",
    '  File "/hw/main.py", line 3, in <module>',
    "    x",
    error,
  ].join("\n");

describe("freshRunItem with the real card library", () => {
  it.each([
    ["NameError", "NameError: name 'totl' is not defined"],
    ["ZeroDivisionError", "ZeroDivisionError: division by zero"],
    ["ModuleNotFoundError", "ModuleNotFoundError: No module named 'pandas'"],
  ])("takes the hint for %s from a card, not from the fallback", (type, error) => {
    const item = freshRunItem(failed(traceback(error)), ctx);
    const fallback = `The program ${plainWords(type)} See line 3.`;
    expect(item.state).toBe("fail");
    expect(item.title).toBe(`Stops with ${error}`);
    expect(item.hint).toBeTruthy();
    expect(item.hint).not.toBe(fallback);
    expect(item.hint).toMatch(/\S[.!?] See line 3\.$/);
    expect(item.link).toEqual({ file: "/hw/main.py", line: 3 });
  });

  it("uses the fallback for an error the library has no card for", () => {
    const item = freshRunItem(failed(traceback("AssertionError")), ctx);
    expect(item.hint).toBe("The program fails one of its own assert statements. See line 3.");
  });
});
