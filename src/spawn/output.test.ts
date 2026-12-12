import { describe, expect, it } from "vitest";

import { MAX_LINE_CHARS, OutputModel, stripAnsi } from "./output";

/** A model whose flush only runs when the test asks. */
function model(maxLines?: number) {
  const m = new OutputModel({ maxLines, schedule: () => {} });
  const flushed = () => {
    m.flush();
    return m.lines.map((l) => [l.stream, l.text] as const);
  };
  return { m, flushed };
}

describe("OutputModel lines", () => {
  it("splits chunks into lines and keeps a partial line open", () => {
    const { m, flushed } = model();
    m.append("stdout", "hello\nwor");
    m.append("stdout", "ld\n");
    expect(flushed()).toEqual([
      ["stdout", "hello"],
      ["stdout", "world"],
    ]);
  });

  it("does not flush until asked", () => {
    const { m } = model();
    m.append("stdout", "x\n");
    expect(m.lines).toHaveLength(0);
    m.flush();
    expect(m.lines).toHaveLength(1);
  });

  it("keeps stdout and stderr on separate lines when interleaved", () => {
    const { m, flushed } = model();
    m.append("stdout", "loading");
    m.append("stderr", "warn\n");
    m.append("stdout", " done\n");
    expect(flushed()).toEqual([
      ["stdout", "loading done"],
      ["stderr", "warn"],
    ]);
  });

  it("makes an empty line for a bare newline", () => {
    const { m, flushed } = model();
    m.append("stdout", "\n\n");
    expect(flushed()).toEqual([
      ["stdout", ""],
      ["stdout", ""],
    ]);
  });

  it("handles CRLF as one line break", () => {
    const { m, flushed } = model();
    m.append("stdout", "a\r\nb\r\n");
    expect(flushed()).toEqual([
      ["stdout", "a"],
      ["stdout", "b"],
    ]);
  });
});

describe("OutputModel rich", () => {
  it("closes open lines and adds a rich block in order", () => {
    const { m } = model();
    m.append("stdout", "before");
    m.appendRich({ kind: "text", text: "array([1, 2])" }, 3);
    m.append("stdout", "after\n");
    m.flush();
    expect(m.lines.map((l) => [l.stream, l.text, l.exec ?? null])).toEqual([
      ["stdout", "before", null],
      ["pool", "array([1, 2])", 3],
      ["stdout", "after", null],
    ]);
    expect(m.lines[1]?.rich?.kind).toBe("text");
  });

  it("summarises non-text payloads for copy and find", () => {
    const { m } = model();
    m.appendRich(
      {
        kind: "array",
        library: "numpy",
        shape: [3, 64, 64],
        dtype: "float64",
        device: null,
        requiresGrad: null,
        stats: null,
        preview: [],
        previewAxes: null,
      },
      1,
    );
    m.flush();
    expect(m.text()).toBe("[numpy array shape (3, 64, 64) float64]");
  });
});

describe("OutputModel stdin", () => {
  it("puts the answer on the prompt's line, and the reply on the next", () => {
    const { m, flushed } = model();
    m.append("stdout", "What is your name? ");
    m.append("stdin", "Toad\n");
    m.append("stdout", "Hello, Toad!\n");
    expect(flushed()).toEqual([
      ["stdout", "What is your name? Toad"],
      ["stdout", "Hello, Toad!"],
    ]);
  });

  it("marks how a run ended, and only that line", () => {
    const { m, flushed } = model();
    m.append("stdout", "done\n");
    m.system("Finished in 0.1s", "ok");
    flushed();
    expect(m.lines.map((l) => l.tone)).toEqual([undefined, "ok"]);
  });

  it("keeps input with no prompt before it on a line of its own", () => {
    const { m, flushed } = model();
    m.append("stdout", "ready\n");
    m.append("stdin", "go\n");
    expect(flushed()).toEqual([
      ["stdout", "ready"],
      ["stdin", "go"],
    ]);
  });

  it("names the line a program is waiting on, until it is answered", () => {
    const { m, flushed } = model();
    m.append("stdout", "loading\n");
    flushed();
    expect(m.promptLine()).toBeNull();
    m.append("stdout", "Net price: ");
    flushed();
    expect(m.promptLine()).toBe(m.lines[m.lines.length - 1]?.id);
    m.append("stdin", "100\n");
    flushed();
    expect(m.promptLine()).toBeNull();
  });
});

describe("OutputModel carriage return", () => {
  it("rewrites the current line in place like tqdm", () => {
    const { m, flushed } = model();
    m.append("stderr", " 10%|#         | 1/10\r");
    m.append("stderr", " 20%|##        | 2/10\r");
    m.append("stderr", "100%|##########| 10/10\n");
    expect(flushed()).toEqual([["stderr", "100%|##########| 10/10"]]);
  });

  it("overwrites only the written columns, keeping a longer tail", () => {
    const { m, flushed } = model();
    m.append("stdout", "abcdef\rXY\n");
    expect(flushed()).toEqual([["stdout", "XYcdef"]]);
  });

  it("survives a CR split across chunks", () => {
    const { m, flushed } = model();
    m.append("stdout", "old text");
    m.append("stdout", "\r");
    m.append("stdout", "new text\n");
    expect(flushed()).toEqual([["stdout", "new text"]]);
  });
});

describe("OutputModel ansi", () => {
  it("strips colour and cursor escapes", () => {
    expect(stripAnsi("\x1b[31mred\x1b[0m \x1b[2K\x1b[1Gbar")).toBe("red bar");
    expect(stripAnsi("\x1b]0;title\x07text")).toBe("text");
  });

  it("strips escapes inside appended text", () => {
    const { m, flushed } = model();
    m.append("stdout", "\x1b[1;32mok\x1b[0m\n");
    expect(flushed()).toEqual([["stdout", "ok"]]);
  });
});

describe("OutputModel croaks", () => {
  const traceback =
    'Traceback (most recent call last):\n  File "/b/train.py", line 12, in <module>\n    main()\nValueError: bad shape\n';

  it("tags traceback lines as croak with links on frames", () => {
    const { m, flushed } = model();
    m.append("stderr", "warning first\n");
    m.append("stderr", traceback);
    m.append("stderr", "after\n");
    expect(flushed()).toEqual([
      ["stderr", "warning first"],
      ["croak", "Traceback (most recent call last):"],
      ["croak", '  File "/b/train.py", line 12, in <module>'],
      ["croak", "    main()"],
      ["croak", "ValueError: bad shape"],
      ["stderr", "after"],
    ]);
    expect(m.lines[2]?.link).toEqual({ file: "/b/train.py", line: 12 });
    expect(m.lines[4]?.link).toBeUndefined();
  });

  it("tags a traceback that arrives in many chunks", () => {
    const { m, flushed } = model();
    for (const ch of traceback) m.append("stderr", ch);
    expect(flushed().every(([s]) => s === "croak")).toBe(true);
  });

  it("tags the SyntaxError form", () => {
    const { m, flushed } = model();
    m.append(
      "stderr",
      '  File "/b/x.py", line 3\n    def f(:\n          ^\nSyntaxError: invalid syntax\n',
    );
    expect(flushed().map(([s]) => s)).toEqual(["croak", "croak", "croak", "croak"]);
  });

  it("never tags stdout as croak", () => {
    const { m, flushed } = model();
    m.append("stdout", traceback);
    expect(flushed().every(([s]) => s === "stdout")).toBe(true);
  });
});

describe("OutputModel housekeeping", () => {
  it("caps lines by dropping the oldest", () => {
    const { m, flushed } = model(3);
    m.append("stdout", "1\n2\n3\n4\n5\n");
    expect(flushed().map(([, t]) => t)).toEqual(["3", "4", "5"]);
    m.append("stdout", "6\n");
    expect(flushed().map(([, t]) => t)).toEqual(["4", "5", "6"]);
  });

  it("keeps writing to an open line after a trim", () => {
    const { m, flushed } = model(2);
    m.append("stdout", "1\n2\n3\npart");
    flushed();
    m.append("stdout", "ial\n");
    expect(flushed().map(([, t]) => t)).toEqual(["3", "partial"]);
  });

  it("clears everything including pending and open lines", () => {
    const { m, flushed } = model();
    m.append("stdout", "keep");
    flushed();
    m.append("stdout", "pending");
    m.clear();
    expect(m.lines).toHaveLength(0);
    m.append("stdout", "fresh\n");
    expect(flushed()).toEqual([["stdout", "fresh"]]);
  });

  it("starts the next run under its header, not on the last run's unfinished line", () => {
    const { m, flushed } = model();
    m.append("stdout", "Name: ");
    m.system("stopped after 2.0s");
    m.system("run b.py");
    m.append("stdout", "hello\n");
    expect(flushed()).toEqual([
      ["stdout", "Name: "],
      ["system", "stopped after 2.0s"],
      ["system", "run b.py"],
      ["stdout", "hello"],
    ]);
  });

  it("keeps showing a progress bar whose line the cap dropped", () => {
    const { m, flushed } = model(3);
    m.append("stderr", " 10%|#         | 1/10\r");
    m.append("stdout", "a\nb\nc\nd\n");
    m.flush();
    m.append("stderr", " 20%|##        | 2/10\r");
    expect(flushed()).toContainEqual(["stderr", " 20%|##        | 2/10"]);
  });

  it("moves back on backspace, so a Keras progress bar redraws in place", () => {
    const { m, flushed } = model();
    const bar1 = "1/3 [=>....] - loss: 0.90";
    const bar2 = "2/3 [===>..] - loss: 0.70";
    m.append("stdout", bar1);
    m.append("stdout", `${"\b".repeat(bar1.length)}\r${bar2}`);
    m.append("stdout", "ab\b\bcd\n");
    expect(flushed()).toEqual([["stdout", `${bar2}cd`]]);
  });

  it("strips a colour sequence split across two chunks", () => {
    const { m, flushed } = model();
    m.append("stdout", "loss \x1b[3");
    m.append("stdout", "2m0.5\x1b[0m\n");
    m.append("stderr", "warn \x1b");
    m.append("stderr", "[33mslow\x1b[0m\n");
    expect(flushed()).toEqual([
      ["stdout", "loss 0.5"],
      ["stderr", "warn slow"],
    ]);
  });

  it("system notes get their own line", () => {
    const { m, flushed } = model();
    m.append("stdout", "no newline");
    m.system("exited");
    expect(flushed()).toEqual([
      ["stdout", "no newline"],
      ["system", "exited"],
    ]);
  });
});

describe("OutputModel under a flood", () => {
  it("cuts lines the cap would drop before they are written", () => {
    const { m, flushed } = model(3);
    m.append("stdout", "a\nb\nc\nd\n");
    m.append("stdout", "e\nf\n");
    expect(flushed()).toEqual([
      ["stdout", "d"],
      ["stdout", "e"],
      ["stdout", "f"],
    ]);
    expect(m.dropped()).toBe(3);
  });

  it("keeps an unfinished last line when it cuts", () => {
    const { m, flushed } = model(2);
    m.append("stdout", "a\nb\nc\nName: ");
    expect(flushed()).toEqual(
      [
        ["stdout", "b"],
        ["stdout", "c"],
        ["stdout", "Name: "],
      ].slice(-2),
    );
    expect(m.promptLine()).not.toBeNull();
  });

  it("does not join what survives a cut onto an older unfinished line", () => {
    const { m, flushed } = model(2);
    m.append("stdout", "old");
    m.flush();
    m.append("stdout", " tail\na\nb\nc\n");
    expect(flushed()).toEqual([
      ["stdout", "b"],
      ["stdout", "c"],
    ]);
  });

  it("never cuts notes from SPAWN itself", () => {
    const { m, flushed } = model(4);
    m.append("stdout", "a\nb\n");
    m.system("Finished in 1.0s");
    m.append("stdout", "c\nd\ne\n");
    const lines = flushed();
    expect(lines).toContainEqual(["system", "Finished in 1.0s"]);
    expect(lines[lines.length - 1]).toEqual(["stdout", "e"]);
  });

  it("leaves a batch that fits alone", () => {
    const { m, flushed } = model(5);
    m.append("stdout", "a\nb\n");
    expect(flushed()).toEqual([
      ["stdout", "a"],
      ["stdout", "b"],
    ]);
    expect(m.dropped()).toBe(0);
  });

  it("continues a line with no break on a new row past the length limit", () => {
    const { m } = model();
    m.append("stdout", ".".repeat(MAX_LINE_CHARS + 5));
    m.flush();
    expect(m.lines.map((l) => l.text.length)).toEqual([MAX_LINE_CHARS, 5]);
  });
});

describe("OutputModel.whenFlushed", () => {
  it("calls back at once when nothing is waiting to be drawn", () => {
    const { m } = model();
    let calls = 0;
    m.whenFlushed(() => calls++);
    expect(calls).toBe(1);
  });

  it("waits for the flush that draws what was appended", () => {
    const { m } = model();
    let calls = 0;
    m.append("stdout", "x\n");
    m.whenFlushed(() => calls++);
    expect(calls).toBe(0);
    m.flush();
    expect(calls).toBe(1);
    m.flush();
    expect(calls).toBe(1);
  });

  it("does not leave a caller waiting when the output is cleared", () => {
    const { m } = model();
    let calls = 0;
    m.append("stdout", "x\n");
    m.whenFlushed(() => calls++);
    m.clear();
    expect(calls).toBe(1);
  });
});

describe("OutputModel.promptLine with a quiet period", () => {
  function waiting() {
    let confirm: (() => void) | null = null;
    let cancelled = 0;
    const m = new OutputModel({
      schedule: () => {},
      promptDelay: (fn) => {
        confirm = fn;
        return () => {
          confirm = null;
          cancelled++;
        };
      },
    });
    return { m, confirm: () => confirm?.(), cancelled: () => cancelled };
  }

  it("is not a question until the line has stayed quiet", () => {
    const { m, confirm } = waiting();
    m.append("stdout", "Name: ");
    m.flush();
    expect(m.promptLine()).toBeNull();
    confirm();
    expect(m.promptLine()).not.toBeNull();
  });

  it("never asks when more output follows straight away", () => {
    const { m, confirm, cancelled } = waiting();
    m.append("stdout", "Loading");
    m.flush();
    m.append("stdout", " done\n");
    m.flush();
    expect(cancelled()).toBe(1);
    confirm();
    expect(m.promptLine()).toBeNull();
  });

  it("keeps the question while the answer is echoed onto its line", () => {
    const { m, confirm } = waiting();
    m.append("stdout", "Name: ");
    m.flush();
    confirm();
    const asked = m.promptLine();
    m.append("stdout", "S");
    m.flush();
    expect(m.promptLine()).toBe(asked);
  });
});
