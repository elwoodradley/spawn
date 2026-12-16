"""Runs every bundled example and checks the numbers the exercises quote.

For people working on SPAWN. It is not copied to the student. CI does not
run it, so run it yourself whenever you change anything under examples/:

    python3 examples/run_examples.py <python> [<python> ...]

Each <python> is the full path of an interpreter to test with. Run it with
the oldest Python SPAWN supports (3.9, bare) and with the newest one you
have that has pandas installed, for example:

    python3 examples/run_examples.py /usr/bin/python3 .venv/bin/python

With no argument it uses the interpreter running this script.

What it does, for each interpreter:

- copies examples/ to a temporary folder and runs every .py file from its
  own folder, the way `python file.py` would, with time.sleep switched off;
- answers input() for the files that ask, and expects the error from the
  files that fail on purpose;
- skips a file whose package (pandas, numpy, torch) is not installed in
  that interpreter, and says so (it only checks that the file is valid
  Python for that version);
- checks that make_fruit.py still writes the fruit.csv in the repository,
  and that the planted problems are the ones documented;
- checks the results that the comments in examples/first_model rely on,
  and that the comments still quote them, so the two cannot drift apart.

It prints one line per check and exits non-zero if any failed. Standard
library only, and it must keep running on Python 3.9.
"""

import csv
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))

# Runs a file as __main__ from the current folder with time.sleep switched
# off, so the training examples do not take a minute each.
RUNNER = (
    "import runpy, sys, time\n"
    "time.sleep = lambda seconds: None\n"
    "sys.argv = [sys.argv[1]]\n"
    "runpy.run_path(sys.argv[0], run_name='__main__')\n"
)

# What to type for the files that call input().
STDIN = {
    "beginner/03_input.py": "Sam\n12\n",
    "beginner/04_if_else.py": "18\n",
    # The secret number is random: offer every possible guess in turn.
    "beginner/08_guessing_game.py": "".join(f"{n}\n" for n in range(1, 21)),
    "tour/main.py": "Sam\n2\n",
}

# Files that stop with an error on purpose, and the error to expect.
FAILS_WITH = {
    "beginner/09_fix_the_mistake.py": "NameError",
    "tour/error.py": "ZeroDivisionError",
    "tour/syntax_error.py": "SyntaxError",
    "tour/tensor_shapes.py": "Error",  # AssertionError bare, ValueError with numpy
}

# Files that import a package the interpreter may not have.
NEEDS = {
    "tour/renderers.py": "numpy",
    "tour/dataframe.py": "pandas",
    "tour/torch_train.py": "torch",
    "first_model/2_inspect_and_fix.py": "pandas",
    "first_model/3_train_and_inspect.py": "pandas",
}

# Not examples: tools for contributors.
NOT_EXAMPLES = {"first_model/make_fruit.py"}

# The last line each learning rate prints in exercise 4. docs/PHASE2_PROPOSAL.md
# section 3.4 and the prompts in exercises 4 and 5 rely on these.
LEARNING_RATE_LINES = {
    "0.15": "epoch 60/60 loss: 0.1674 acc: 0.953",
    "0.015": "epoch 60/60 loss: 0.4119 acc: 0.953",
}
HELD_OUT_LINES = {
    "0.15": "epoch 60/60 loss: 0.1641 val_loss: 0.1782 acc: 0.953 val_acc: 0.940",
    "0.015": "epoch 60/60 loss: 0.4062 val_loss: 0.4217 acc: 0.953 val_acc: 0.950",
}


class Report:
    def __init__(self):
        self.passed = 0
        self.failed = 0
        self.skipped = 0

    def check(self, ok, what, detail=""):
        if ok:
            self.passed += 1
            print(f"  ok    {what}")
        else:
            self.failed += 1
            print(f"  FAIL  {what}")
            for line in str(detail).strip().splitlines()[-12:]:
                print(f"        {line}")
        return ok

    def skip(self, what, why):
        self.skipped += 1
        print(f"  skip  {what}: {why}")


def run(python, folder, file, stdin=""):
    """Run one file from its own folder. Returns (exit code, stdout, stderr)."""
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1", PYTHONIOENCODING="utf-8")
    done = subprocess.run(
        [python, "-c", RUNNER, file],
        cwd=folder,
        input=stdin,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=300,
        env=env,
    )
    return done.returncode, done.stdout, done.stderr


def has_package(python, name):
    done = subprocess.run([python, "-c", f"import {name}"], capture_output=True)
    return done.returncode == 0


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def flat(text):
    """Comment text as one line: no `#`, no line breaks, single spaces."""
    return re.sub(r"\s+", " ", re.sub(r"(?m)^\s*#", " ", text))


def example_files(root):
    found = []
    for folder in sorted(os.listdir(root)):
        path = os.path.join(root, folder)
        if not os.path.isdir(path):
            continue
        for name in sorted(os.listdir(path)):
            rel = f"{folder}/{name}"
            if name.endswith(".py") and rel not in NOT_EXAMPLES:
                found.append(rel)
    return found


def check_every_file_runs(report, python, root, packages):
    for rel in example_files(root):
        needs = NEEDS.get(rel)
        folder, name = rel.split("/")
        if needs and not packages[needs]:
            # Not run, but it must at least be Python this version can read.
            parse = "import sys; compile(open(sys.argv[1], encoding='utf-8').read(), sys.argv[1], 'exec')"
            done = subprocess.run(
                [python, "-c", parse, os.path.join(root, folder, name)], capture_output=True, text=True
            )
            report.check(done.returncode == 0, f"{rel} is valid Python here", done.stderr)
            report.skip(rel, f"not run: it needs {needs}, which this Python does not have")
            continue
        code, out, err = run(python, os.path.join(root, folder), name, STDIN.get(rel, ""))
        expected = FAILS_WITH.get(rel)
        if expected:
            ok = code != 0 and expected in err
            report.check(ok, f"{rel} stops with {expected}, as it is meant to", err)
        else:
            report.check(code == 0, f"{rel} runs", err)
            if code == 0 and "Warning" in err:
                report.check(False, f"{rel} prints no warnings", err)


def check_fruit_file(report, python, root):
    """The data file is what the generator writes and holds what was planted."""
    folder = os.path.join(root, "first_model")
    committed = read(os.path.join(folder, "fruit.csv"))
    code, _out, err = run(python, folder, "make_fruit.py")
    again = read(os.path.join(folder, "fruit.csv")) if code == 0 else ""
    report.check(again == committed, "make_fruit.py writes the fruit.csv in the repository", err)

    rows = list(csv.DictReader(committed.splitlines()))
    ids = [row["id"] for row in rows]
    whole = [tuple(row.values()) for row in rows]
    facts = {
        "121 rows": len(rows) == 121,
        "ids are not in order": ids != sorted(ids),
        "one row appears twice": len(whole) - len(set(whole)) == 1 and len(set(ids)) == 120,
        "weight_g: 5 empty": sum(row["weight_g"] == "" for row in rows) == 5,
        "weight_g: one n/a": sum(row["weight_g"] == "n/a" for row in rows) == 1,
        "every other weight is digits": sum(not row["weight_g"].isdigit() for row in rows) == 6,
        "width_mm: 3 empty": sum(row["width_mm"] == "" for row in rows) == 3,
        "colour: none empty, all from 0 to 1": all(
            row["colour"] != "" and 0 <= float(row["colour"]) <= 1 for row in rows
        ),
        "kind: 2 Apple": sum(row["kind"] == "Apple" for row in rows) == 2,
        "kind: 1 empty": sum(row["kind"] == "" for row in rows) == 1,
        "kind: nothing else odd": {row["kind"] for row in rows} == {"apple", "orange", "Apple", ""},
    }
    for what, ok in facts.items():
        report.check(ok, f"fruit.csv, {what}")
    problem_rows = [
        row["id"]
        for row in rows
        if not row["weight_g"].isdigit() or row["width_mm"] == "" or row["kind"] in ("Apple", "")
    ]
    report.check(
        len(problem_rows) == len(set(problem_rows)) == 12,
        "fruit.csv, each planted problem is in a different row",
        problem_rows,
    )


def check_exercise_1(report, python, root):
    folder = os.path.join(root, "first_model")
    code, out, err = run(python, folder, "1_count_empty_cells.py")
    want = [
        "121 rows",
        "id: 0 empty",
        "weight_g: 5 empty",
        "width_mm: 3 empty",
        "colour: 0 empty",
        "kind: 1 empty",
    ]
    report.check(code == 0 and out.split("\n")[:6] == want, "exercise 1 prints the counts", out + err)


def check_exercise_2(report, python, root):
    folder = os.path.join(root, "first_model")
    code, out, err = run(python, folder, "2_inspect_and_fix.py")
    lines = [" ".join(line.split()) for line in out.splitlines()]
    report.check(code == 0, "exercise 2 runs as a plain script", err)
    report.check(lines[:1] == ["(121, 5)"], "exercise 2 loads 121 rows and 5 columns", out)
    report.check(
        lines[1:6] == ["id 0", "weight_g 6", "width_mm 3", "colour 0", "kind 1"],
        "exercise 2: pandas counts 6 missing weights, one more than the loop in exercise 1",
        out,
    )
    report.check("6 weights missing" in lines, "exercise 2: still 6 after pd.to_numeric", out)
    report.check("Apple 2" in lines, "exercise 2: kind holds Apple twice before the fix", out)
    report.check(
        lines.count("apple 60") == 1 and lines.count("orange 60") == 2,
        "exercise 2: two kinds, 60 of each, after the fix",
        out,
    )
    report.check("(115, 5)" in lines, "exercise 2: choice A leaves 115 rows", out)
    report.check(
        lines[-6:-1] == ["id 0", "weight_g 0", "width_mm 3", "colour 0", "kind 1"],
        "exercise 2: width_mm and kind still have gaps at the end",
        out,
    )

    # What the dataset check card would say comes from pandas itself.
    probe = (
        "import pandas as pd\n"
        "df = pd.read_csv('fruit.csv')\n"
        "print(df['kind'].nunique(), df['weight_g'].isna().sum())\n"
        "text = pd.read_csv('fruit.csv', keep_default_na=False)['weight_g']\n"
        "other = text.replace('n/a', 'unknown').replace('', None)\n"
        "print(other.isna().sum(), pd.to_numeric(other, errors='coerce').isna().sum())\n"
    )
    done = subprocess.run([python, "-c", probe], cwd=folder, capture_output=True, text=True)
    report.check(
        done.stdout.split() == ["3", "6", "5", "6"],
        "exercise 2: kind has 3 distinct values; 'unknown' is only missing after pd.to_numeric",
        done.stdout + done.stderr,
    )

    said = flat(read(os.path.join(folder, "2_inspect_and_fix.py")))
    for quote in [
        "The check says 6 missing in weight_g. Your loop in exercise 1 said 5. Why?",
        'kind "has only 3 distinct values"',
        "counted it with the 5 empty cells: 6.",
        "two rows say Apple",
        "remove the 6 rows that have no weight",
    ]:
        report.check(quote in said, f"exercise 2 still says: {quote}")


def check_exercise_3(report, python, root):
    folder = os.path.join(root, "first_model")
    code, out, err = run(python, folder, "3_train_and_inspect.py")
    report.check(code == 0, "exercise 3 runs", err)
    report.check("113 fruits left after cleaning" in out, "exercise 3 trains on 113 fruits", out)
    report.check(
        "Right: 104 of 113 fruits. Accuracy: 0.920" in out, "exercise 3 gets 104 of 113 right", out
    )
    wrong = re.findall(r"^  (F\d\d\d)  weight \d+ g  colour \d\.\d\d  is ", out, re.M)
    ids = [row["id"] for row in csv.DictReader(read(os.path.join(folder, "fruit.csv")).splitlines())]
    report.check(
        len(wrong) == 9 and all(i in ids for i in wrong),
        "exercise 3 lists the 9 wrong rows by ids that are in fruit.csv",
        out,
    )


def last_epoch_line(python, folder, name, learning_rate):
    """Run a copy of the file with LR set, and return its last `epoch` line."""
    source = read(os.path.join(folder, name))
    if source.count("\nLR = 0.15\n") != 1:
        return "", f"{name} no longer has exactly one line that says LR = 0.15"
    copy = f"lr_{learning_rate.replace('.', '_')}_{name}"
    with open(os.path.join(folder, copy), "w", encoding="utf-8") as f:
        f.write(source.replace("\nLR = 0.15\n", f"\nLR = {learning_rate}\n"))
    code, out, err = run(python, folder, copy)
    os.remove(os.path.join(folder, copy))
    epochs = [line for line in out.splitlines() if line.startswith("epoch ")]
    return (epochs[-1] if epochs and code == 0 else ""), out[-400:] + err[-400:]


def check_learning_rates(report, python, root):
    folder = os.path.join(root, "first_model")
    for name, lines in [("4_learning_rate.py", LEARNING_RATE_LINES), ("5_held_out.py", HELD_OUT_LINES)]:
        for learning_rate, want in lines.items():
            got, detail = last_epoch_line(python, folder, name, learning_rate)
            report.check(got == want, f"{name} with LR = {learning_rate} ends: {want}", got or detail)

    # The tour's train.py is the same program without the prompts.
    got, detail = last_epoch_line(python, os.path.join(root, "tour"), "train.py", "0.15")
    report.check(got == LEARNING_RATE_LINES["0.15"], "tour/train.py ends on the same line", detail)

    four = flat(read(os.path.join(folder, "4_learning_rate.py")))
    five = flat(read(os.path.join(folder, "5_held_out.py")))
    report.check(
        "Change LR to 0.015" in four and "After 60 rounds" in four,
        "exercise 4 still asks for LR = 0.015 after 60 rounds",
    )
    report.check(
        "In exercise 4 the two learning rates gave the same accuracy." in five
        and "with LR = 0.15 and again with LR = 0.015" in five,
        "exercise 5 still says the two learning rates gave the same accuracy in exercise 4",
    )
    report.check(
        "100 of the points are kept back" in five and "the other 300" in five,
        "exercise 5 still says 100 points are held out of 400",
    )


def check_interpreter(python, report):
    version = subprocess.run(
        [python, "-c", "import sys; print('.'.join(map(str, sys.version_info[:3])))"],
        capture_output=True,
        text=True,
    ).stdout.strip()
    packages = {name: has_package(python, name) for name in ("pandas", "numpy", "torch")}
    have = ", ".join(name for name, ok in packages.items() if ok) or "no packages"
    print(f"\nPython {version} ({python}) with {have}")

    with tempfile.TemporaryDirectory() as temp:
        root = os.path.join(temp, "examples")
        shutil.copytree(HERE, root, ignore=shutil.ignore_patterns("__pycache__"))
        check_every_file_runs(report, python, root, packages)
        check_fruit_file(report, python, root)
        check_exercise_1(report, python, root)
        check_learning_rates(report, python, root)
        if packages["pandas"]:
            check_exercise_2(report, python, root)
            check_exercise_3(report, python, root)
        else:
            report.skip("the numbers in exercises 2 and 3", "they need pandas")


def main():
    pythons = sys.argv[1:] or [sys.executable]
    report = Report()
    for python in pythons:
        check_interpreter(python, report)
    print(f"\n{report.passed} passed, {report.failed} failed, {report.skipped} skipped")
    if not any(has_package(python, "pandas") for python in pythons):
        print("No interpreter here had pandas, so exercises 2 and 3 were not run.")
    sys.exit(1 if report.failed else 0)


if __name__ == "__main__":
    main()
