import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ErrorContext } from "../errors/types";
import type { Croak } from "../spawn/croak";
import type { RunResult } from "./process";

// The card library's wording is not this file's business: `explain` is a
// stand-in that has no card unless a test gives it one.
// `freshRun.cards.test.ts` runs against the real library.
const explain = vi.fn<(croak: Croak, context: ErrorContext) => { title: string } | null>(
  () => null,
);
vi.mock("../errors/match", () => ({ explain }));

const { formatTimeLimit, freshRunItem, innermostProjectFrame, lastTraceback, plainWords } =
  await import("./freshRun");

beforeEach(() => {
  explain.mockReset();
  explain.mockReturnValue(null);
});

const ctx = { file: "/hw/main.py", root: "/hw", timeoutSeconds: 120 };
const result = (patch: Partial<RunResult>): RunResult => ({
  stdout: "",
  stderr: "",
  code: 0,
  timedOut: false,
  cancelled: false,
  startFailure: null,
  ...patch,
});

const NAME_ERROR = [
  "Traceback (most recent call last):",
  '  File "/hw/main.py", line 12, in <module>',
  "    main()",
  '  File "/hw/helpers.py", line 4, in main',
  "    print(df)",
  '  File "/usr/lib/python3.12/site.py", line 1, in x',
  "    pass",
  "NameError: name 'df' is not defined",
].join("\n");

describe("lastTraceback and innermostProjectFrame", () => {
  it("parses the final traceback and picks the deepest frame in the project", () => {
    const croak = lastTraceback(`warning: something\n${NAME_ERROR}\n`);
    expect(croak?.type).toBe("NameError");
    expect(innermostProjectFrame(croak!, "/hw", "/hw/main.py")).toEqual({
      file: "/hw/helpers.py",
      line: 4,
      name: "main",
    });
    expect(innermostProjectFrame(croak!, null, "/hw/main.py")?.line).toBe(12);
    expect(lastTraceback("no error here")).toBeNull();
  });
});

describe("freshRunItem", () => {
  it("is green on exit 0 with the output in the details", () => {
    const item = freshRunItem(result({ stdout: "hello\n" }), ctx);
    expect(item.state).toBe("pass");
    expect(item.detail).toBe("hello\n");
  });

  it("explains a traceback in plain words and links the innermost project frame", () => {
    const item = freshRunItem(result({ code: 1, stderr: NAME_ERROR }), ctx);
    expect(item.state).toBe("fail");
    expect(item.title).toBe("Stops with NameError: name 'df' is not defined");
    expect(item.hint).toContain("only in the Interactive Console");
    expect(item.hint).toContain("See line 4.");
    expect(item.link).toEqual({ file: "/hw/helpers.py", line: 4 });
    expect(plainWords("ZeroDivisionError")).toContain("zero");
    expect(plainWords("SomethingElse")).toBeNull();
  });

  it("treats EOFError from input() as a note, not a failure", () => {
    const stderr = [
      "Traceback (most recent call last):",
      '  File "/hw/main.py", line 2, in <module>',
      '    name = input("Name: ")',
      "EOFError: EOF when reading a line",
    ].join("\n");
    const item = freshRunItem(result({ code: 1, stderr, stdout: "Name: " }), ctx);
    expect(item.state).toBe("warn");
    expect(item.title).toBe(
      "This program asks for input. Run it yourself with F5 and answer the prompts.",
    );
  });

  it("reports timeouts, cancels, start failures and silent non-zero exits", () => {
    expect(freshRunItem(result({ code: null, timedOut: true }), ctx).title).toBe(
      "Still running after 2 minutes, stopped",
    );
    expect(freshRunItem(result({ code: null, cancelled: true }), ctx).state).toBe("skip");
    expect(freshRunItem(result({ code: null, startFailure: "not found" }), ctx).state).toBe("fail");
    const silent = freshRunItem(result({ code: 3, stderr: "boom" }), ctx);
    expect(silent.title).toBe("The program ended by reporting a problem (exit code 3)");
    expect(freshRunItem(result({ code: null }), ctx).title).toBe(
      "The program was killed before it finished",
    );
  });
});

describe("freshRunItem hint", () => {
  it("comes from the error-card library when it has a card", () => {
    explain.mockReturnValue({ title: "Card title from the library" });
    const item = freshRunItem(result({ code: 1, stderr: NAME_ERROR }), { ...ctx, cwd: "/hw/src" });
    expect(item.hint).toBe("Card title from the library. See line 4.");
    expect(explain).toHaveBeenCalledTimes(1);
    expect(explain.mock.calls[0]?.[0].type).toBe("NameError");
    expect(explain.mock.calls[0]?.[1]).toEqual({
      source: "run",
      cwd: "/hw/src",
      projectRoot: "/hw",
      consoleVariables: [],
    });
  });

  it("does not double the full stop of a card title that already ends a sentence", () => {
    explain.mockReturnValue({ title: "Is this a typo?" });
    expect(freshRunItem(result({ code: 1, stderr: NAME_ERROR }), ctx).hint).toBe(
      "Is this a typo? See line 4.",
    );
  });

  it("falls back to the plain words, which no longer blame the console for a typo", () => {
    const item = freshRunItem(result({ code: 1, stderr: NAME_ERROR }), ctx);
    expect(item.hint).toBe(
      "The program uses a name Python does not know at that point. Check the spelling; anything defined only in the Interactive Console must also be defined in the file. See line 4.",
    );
    expect(plainWords("ValueError")).not.toContain("content");
    expect(plainWords("KeyError")).toContain("column");
  });
});

describe("freshRunItem wording", () => {
  it("says the file runs on its own without mentioning exit codes", () => {
    expect(freshRunItem(result({}), ctx).title).toBe(
      "The whole file runs from start to finish on its own",
    );
  });

  it("explains a silent non-zero exit and where to read more", () => {
    const silent = freshRunItem(result({ code: 3, stderr: "boom" }), ctx);
    expect(silent.hint).toBe(
      "Usually it called sys.exit() or exit(). Open Output below to read what it printed.",
    );
    expect(freshRunItem(result({ code: null }), ctx).hint).toBe(
      "Open Output below to read what it printed.",
    );
  });

  it("prints seconds when the time limit is under a minute", () => {
    const timedOut = (timeoutSeconds: number) =>
      freshRunItem(result({ code: null, timedOut: true }), { ...ctx, timeoutSeconds }).title;
    expect(timedOut(10)).toBe("Still running after 10 seconds, stopped");
    expect(timedOut(29)).toBe("Still running after 29 seconds, stopped");
    expect(timedOut(60)).toBe("Still running after 1 minute, stopped");
    expect(timedOut(90)).toBe("Still running after 1 minute 30 seconds, stopped");
    expect(timedOut(300)).toBe("Still running after 5 minutes, stopped");
    expect(formatTimeLimit(1)).toBe("1 second");
    expect(formatTimeLimit(61)).toBe("1 minute 1 second");
  });
});
