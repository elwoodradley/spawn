import { describe, expect, it } from "vitest";

import { classifyPath, creationOf, isAbsolutePath, pathsItem, scanPaths } from "./paths";
import { insideTry, looksLikePath, tokenize } from "./pathScan";

const src = (...lines: string[]) => lines.join("\n") + "\n";

describe("tokenize", () => {
  it("finds literals with their lines and blanks their insides", () => {
    const { literals, masked } = tokenize(src('x = "a(b"  # "not"', "y = 'c'"));
    expect(literals.map((l) => [l.value, l.line, l.skip])).toEqual([
      ["a(b", 1, false],
      ["c", 2, false],
    ]);
    expect(masked.split("\n")[0]).toBe('x = "   "  # "not"');
  });

  it("skips f-strings, bytes and docstrings but keeps raw strings", () => {
    const { literals } = tokenize(
      src('"""doc data/x.csv"""', 'a = f"{d}/x.csv"', "b = b'x.bin'", 'c = r"data\\\\x.csv"'),
    );
    expect(literals.map((l) => l.skip)).toEqual([true, true, true, false]);
    expect(literals[3]?.value).toBe("data\\\\x.csv");
  });
});

describe("looksLikePath", () => {
  it("accepts data files and anchored paths, rejects prose, tags and formats", () => {
    for (const yes of ["data.csv", "model.pt", "./data", "../in/", "data/", "C:\\x", "/tmp/a"]) {
      expect(looksLikePath(yes), yes).toBe(true);
    }
    for (const no of [
      "epoch 3/10",
      "3/10",
      "/",
      ".csv",
      "train/loss",
      "http://x/y.csv",
      "%d/%m",
      "*.csv",
      "w",
    ]) {
      expect(looksLikePath(no), no).toBe(false);
    }
  });
});

describe("scanPaths", () => {
  it("finds the readers from the brief and marks writes", () => {
    const refs = scanPaths(
      src(
        'df = pd.read_csv("data/train.csv", sep=";")',
        'arr = np.load("weights.npy")',
        'torch.save(model, "out/model.pt")',
        'img = Image.open("cat.png")',
        'cfg = json.load(open("config.json"))',
        'with open("results.txt", "w") as f:',
        '    f.write("hello")',
        'np.savetxt("scores.txt", scores)',
        'p = Path("data")',
      ),
    );
    expect(refs).toEqual([
      { path: "data/train.csv", line: 1, use: "read", via: "pd.read_csv" },
      { path: "weights.npy", line: 2, use: "read", via: "np.load" },
      { path: "out/model.pt", line: 3, use: "write", via: "torch.save" },
      { path: "cat.png", line: 4, use: "read", via: "Image.open" },
      { path: "config.json", line: 5, use: "read", via: "open" },
      { path: "results.txt", line: 6, use: "write", via: "open" },
      { path: "scores.txt", line: 8, use: "write", via: "np.savetxt" },
      { path: "data", line: 9, use: "read", via: "Path" },
    ]);
  });

  it("reads open modes, keyword args and Path methods", () => {
    const refs = scanPaths(
      src(
        'open("a.txt", mode="a")',
        'open(file="b.txt")',
        'open("c.txt", "rb")',
        'Path("out").mkdir(exist_ok=True)',
        'Path("d.txt").write_text("x")',
        'Path("e.txt").open("w")',
      ),
    );
    expect(refs.map((r) => [r.path, r.use])).toEqual([
      ["a.txt", "write"],
      ["b.txt", "read"],
      ["c.txt", "read"],
      ["out", "write"],
      ["d.txt", "write"],
      ["e.txt", "write"],
    ]);
  });

  it("combines literal join arguments and skips anchored ones", () => {
    const refs = scanPaths(
      src(
        'os.path.join("data", "raw", "x.csv")',
        'os.path.join(BASE, "y.csv")',
        'Path(__file__).parent / "z.csv"',
        'ROOT / "w.csv"',
        '", ".join(names)',
      ),
    );
    expect(refs).toEqual([{ path: "data/raw/x.csv", line: 1, use: "read", via: "os.path.join" }]);
  });

  it("treats bare path-looking literals as unknown use and ignores non-path calls", () => {
    const refs = scanPaths(
      src(
        'MODEL = "model.pt"',
        'print("saved to out.csv")',
        'writer.add_scalar("train/loss", 0.1)',
        'if name.endswith(".csv"):',
        'files = ["a.csv", "b.csv"]',
        'spacy.load("en_core_web_sm")',
        'url = "https://example.com/data.csv"',
        'x = "data\\\\raw\\\\in.csv"',
      ),
    );
    expect(refs).toEqual([
      { path: "model.pt", line: 1, use: "unknown", via: null },
      { path: "a.csv", line: 5, use: "unknown", via: null },
      { path: "b.csv", line: 5, use: "unknown", via: null },
      { path: "data/raw/in.csv", line: 8, use: "unknown", via: null },
    ]);
  });

  it("copes with multi-line calls and deduplicates", () => {
    const refs = scanPaths(
      src(
        "df = pd.read_csv(",
        '    "data.csv",',
        "    index_col=0,",
        ")",
        'pd.read_csv("data.csv")',
      ),
    );
    expect(refs).toEqual([{ path: "data.csv", line: 2, use: "read", via: "pd.read_csv" }]);
  });
});

describe("classifyPath", () => {
  const ctx = { file: "/hw/src/main.py", cwdLabel: "src/", otherLabel: "hw/" };
  const ref = (path: string, use: "read" | "write" | "unknown" = "read") => ({
    path,
    line: 3,
    use,
    via: "open",
  });

  it("flags absolute paths whatever else is true", () => {
    expect(isAbsolutePath("/home/me/x.csv")).toBe(true);
    expect(isAbsolutePath("C:/Users/x.csv")).toBe(true);
    expect(isAbsolutePath("~/x.csv")).toBe(true);
    expect(isAbsolutePath("data/x.csv")).toBe(false);
    const row = classifyPath(
      ref("/home/me/x.csv", "write"),
      { fromCwd: true, fromOther: true },
      ctx,
    );
    expect(row.state).toBe("warn");
    expect(row.text).toContain("only works on this machine");
    expect(row.link).toEqual({ file: "/hw/src/main.py", line: 3 });
  });

  it("passes writes and files found from the working directory", () => {
    expect(
      classifyPath(ref("out.csv", "write"), { fromCwd: false, fromOther: false }, ctx).state,
    ).toBe("pass");
    const row = classifyPath(ref("x.csv"), { fromCwd: true, fromOther: false }, ctx);
    expect(row.state).toBe("pass");
    expect(row.text).toBe("x.csv in open(…): found from src/");
  });

  it("fails a file that only resolves from the other folder, naming it", () => {
    const row = classifyPath(ref("data/x.csv"), { fromCwd: false, fromOther: true }, ctx);
    expect(row.state).toBe("fail");
    expect(row.text).toContain("not found from src/");
    expect(row.text).toContain("exists from hw/");
  });

  it("fails a missing read and only warns about a missing unknown", () => {
    expect(classifyPath(ref("nope.csv"), { fromCwd: false, fromOther: false }, ctx).text).toContain(
      "file not found",
    );
    const unknown = classifyPath(
      ref("nope.csv", "unknown"),
      { fromCwd: false, fromOther: null },
      {
        ...ctx,
        otherLabel: null,
      },
    );
    expect(unknown.state).toBe("warn");
  });
});

describe("pathsItem", () => {
  it("summarises rows by their worst state", () => {
    expect(pathsItem([]).state).toBe("skip");
    const pass = { state: "pass" as const, text: "a" };
    const fail = { state: "fail" as const, text: "b" };
    const warn = { state: "warn" as const, text: "c" };
    expect(pathsItem([pass, pass]).title).toBe("2 file paths checked, all found");
    expect(pathsItem([pass, warn]).title).toBe("2 file paths checked, 1 to look at");
    const item = pathsItem([pass, fail, warn]);
    expect(item.state).toBe("fail");
    expect(item.title).toBe("1 file path of 3 will not be found when the program runs");
    expect(item.rows).toHaveLength(3);
  });
});

describe("paths the program deals with itself", () => {
  const ctx = { file: "/hw/main.py", cwdLabel: "hw/", otherLabel: null };
  const missing = { fromCwd: false, fromOther: null };
  /** Scan, then classify every path as if nothing existed on disk yet. */
  const rowsFor = (...lines: string[]) => {
    const refs = scanPaths(src(...lines));
    return refs.map((ref) => classifyPath(ref, missing, ctx, creationOf(ref, refs)));
  };

  it("passes a file that is written and then read with open", () => {
    const rows = rowsFor(
      'with open("scores.txt", "w") as f:',
      '    f.write("1")',
      'print(open("scores.txt").read())',
    );
    expect(rows.map((r) => r.state)).toEqual(["pass", "pass"]);
    expect(rows[1]?.text).toBe(
      "scores.txt in open(…): not there yet; the program creates it on line 1.",
    );
  });

  it("passes to_csv followed by read_csv, and a folder made with os.makedirs", () => {
    const refs = scanPaths(
      src(
        'os.makedirs("out", exist_ok=True)',
        'df.to_csv("out/a.csv")',
        'again = pd.read_csv("out/a.csv")',
        'names = os.listdir("out")',
      ),
    );
    expect(refs.map((r) => [r.path, r.use])).toEqual([
      ["out", "write"],
      ["out/a.csv", "write"],
      ["out/a.csv", "read"],
      ["out", "read"],
    ]);
    const rows = refs.map((ref) => classifyPath(ref, missing, ctx, creationOf(ref, refs)));
    expect(rows.map((r) => r.state)).toEqual(["pass", "pass", "pass", "pass"]);
    expect(rows[2]?.text).toBe(
      "out/a.csv in pd.read_csv(…): not there yet; the program creates it on line 2.",
    );
    expect(rows[3]?.text).toContain("the program creates it on line 1.");
  });

  it("only warns when the line that creates the file comes after the line that reads it", () => {
    const rows = rowsFor('old = open("best.txt").read()', 'open("best.txt", "w").write(old)');
    expect(rows.map((r) => r.state)).toEqual(["warn", "pass"]);
    expect(rows[0]?.text).toContain("The program creates it on line 2, further down.");
  });

  it("still fails a read of a file that nothing creates", () => {
    const rows = rowsFor('open("out.txt", "w")', 'open("in.txt")');
    expect(rows.map((r) => r.state)).toEqual(["pass", "fail"]);
    expect(rows[1]?.text).toBe(
      "in.txt in open(…): file not found from hw/. Python will stop here with FileNotFoundError unless the file is created first.",
    );
  });

  it("does not flag an existence guard, nor the read it protects", () => {
    for (const guard of ["os.path.exists", "os.path.isfile", "os.path.isdir"]) {
      const refs = scanPaths(src(`if ${guard}("save.txt"):`, "    pass"));
      expect(refs, guard).toEqual([
        { path: "save.txt", line: 1, use: "read", via: guard, guarded: true },
      ]);
      const row = classifyPath(refs[0]!, missing, ctx);
      expect(row.state, guard).toBe("pass");
      expect(row.text, guard).toBe(
        `save.txt in ${guard}(…): not there now; the program checks whether it exists first.`,
      );
    }
    const rows = rowsFor('if os.path.exists("save.txt"):', '    data = open("save.txt").read()');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.state).toBe("pass");
    expect(rows[0]?.link?.line).toBe(2);
  });

  it("treats Path(...).exists() and a guarded os.path.join the same way", () => {
    expect(rowsFor('if Path("save.txt").exists():', "    pass").map((r) => r.state)).toEqual([
      "pass",
    ]);
    expect(rowsFor('if Path("data").is_dir():', "    pass").map((r) => r.state)).toEqual(["pass"]);
    expect(
      rowsFor('if os.path.isfile(os.path.join("data", "x.csv")):', "    pass").map((r) => r.state),
    ).toEqual(["pass"]);
    // Without the question, the same Path is still an ordinary read.
    expect(rowsFor('text = Path("save.txt").read_text()').map((r) => r.state)).toEqual(["fail"]);
  });

  it("downgrades a read inside a try block to a warning", () => {
    const refs = scanPaths(
      src(
        "try:",
        '    with open("highscore.txt") as f:',
        "        best = int(f.read())",
        "except FileNotFoundError:",
        "    best = 0",
        '    log = open("log.txt")',
        'after = open("after.txt")',
      ),
    );
    expect(refs.map((r) => [r.path, r.inTry ?? false])).toEqual([
      ["highscore.txt", true],
      ["log.txt", false],
      ["after.txt", false],
    ]);
    const rows = refs.map((ref) => classifyPath(ref, missing, ctx));
    expect(rows.map((r) => r.state)).toEqual(["warn", "fail", "fail"]);
    expect(rows[0]?.text).toBe(
      "highscore.txt in open(…): not found from hw/; fine if the program handles a missing file.",
    );
  });

  it("finds the try block through nested blocks and multi-line calls", () => {
    const lines = [
      "def load():",
      "    try:",
      "        if True:",
      "            df = pd.read_csv(",
      '                "data.csv",',
      "            )",
      "    except OSError:",
      "        pass",
      "    else:",
      '        open("x.txt")',
    ];
    expect(insideTry(lines, 5)).toBe(true);
    expect(insideTry(lines, 8)).toBe(false);
    expect(insideTry(lines, 10)).toBe(false);
    expect(insideTry(lines, 1)).toBe(false);
  });

  it("does not know what open does when the mode is not written out", () => {
    const refs = scanPaths(
      src('open("out.txt", mode)', 'open("log.txt", mode=m)', 'open("in.txt", encoding="utf-8")'),
    );
    expect(refs.map((r) => [r.path, r.use])).toEqual([
      ["out.txt", "unknown"],
      ["log.txt", "unknown"],
      ["in.txt", "read"],
    ]);
    const row = classifyPath(refs[0]!, missing, ctx);
    expect(row.state).toBe("warn");
    expect(row.text).toBe(
      "out.txt in open(…): not found from hw/. Fine if the program creates it first; otherwise check the spelling.",
    );
  });

  it("does not flag webbrowser.open", () => {
    expect(scanPaths(src("import webbrowser", 'webbrowser.open("report.html")'))).toEqual([]);
    expect(scanPaths(src('Image.open("cat.png")')).map((r) => r.use)).toEqual(["read"]);
  });

  it("ignores text that is compared or used as a dictionary key", () => {
    const refs = scanPaths(
      src(
        'if name == "notes.txt":',
        "    pass",
        'if "a.csv" != name:',
        "    pass",
        'sizes = {"a.txt": 1, "b.txt": 2}',
        'DATA = "data.csv"',
      ),
    );
    expect(refs).toEqual([{ path: "data.csv", line: 6, use: "unknown", via: null }]);
  });

  it("warns, not fails, when a guarded path exists only from the other folder", () => {
    const both = { file: "/hw/src/main.py", cwdLabel: "src/", otherLabel: "hw/" };
    const refs = scanPaths(src('if os.path.exists("data/x.csv"):', '    open("data/x.csv")'));
    const row = classifyPath(refs[0]!, { fromCwd: false, fromOther: true }, both);
    expect(row.state).toBe("warn");
    expect(row.text).toBe(
      "data/x.csv in open(…): not found from src/, but it exists from hw/. The program starts in src/, so it looks for the file there. Move the file, or change where programs start in Settings › Run.",
    );
  });
});
