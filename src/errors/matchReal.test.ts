/**
 * Message text captured from real interpreters, Python 3.9 to 3.14, for the
 * mistakes of the first weeks. Where the wording changed between versions,
 * every wording is here with the version that prints it.
 */
import { describe, expect, it } from "vitest";

import { parseCroak } from "../spawn/croak";
import { explain, match, probe } from "./match";
import { closestModule } from "./packages";
import type { ErrorContext, ProbeFs } from "./types";

const CTX: ErrorContext = {
  source: "run",
  cwd: "/home/me/proj",
  projectRoot: "/home/me/proj",
  consoleVariables: [],
};

function croakOf(last: string, through: string[] = []) {
  const inner = through.map((file) => `  File "${file}", line 100, in inner\n    raise\n`).join("");
  const croak = parseCroak(
    `Traceback (most recent call last):\n  File "/home/me/proj/main.py", line 3, in <module>\n    main()\n${inner}${last}\n`,
  );
  if (!croak) throw new Error("test traceback did not parse");
  return croak;
}

/** The card for a traceback ending in `last`, optionally raised inside library files. */
function run(last: string, through: string[] = [], context: ErrorContext = CTX) {
  const ex = explain(croakOf(last, through), context);
  if (!ex) throw new Error(`no explanation for ${last}`);
  return ex;
}

function none(last: string) {
  return explain(croakOf(last), CTX);
}

function fakeFs(existing: string[]): ProbeFs {
  return {
    exists: (p) => Promise.resolve(existing.includes(p)),
    join: (...parts) => parts.join("/"),
    dirName: (p) => p.slice(0, p.lastIndexOf("/")),
  };
}

async function probed(last: string, existing: string[]) {
  const croak = croakOf(last);
  const m = match(croak, CTX);
  if (!m) throw new Error(`no match for ${last}`);
  return probe(m, CTX, fakeFs(existing), croak);
}

const PANDAS = "/home/me/proj/.venv/lib/python3.12/site-packages/pandas/core";
const SKLEARN = "/home/me/proj/.venv/lib/python3.12/site-packages/sklearn/utils/validation.py";

describe("imports", () => {
  it("a misspelled module gets the likely spelling and no install button", () => {
    const ex = run("ModuleNotFoundError: No module named 'numpyy'");
    expect(ex.title).toBe("numpyy isn't installed, or the name is misspelled");
    expect(ex.todo?.[0]).toContain("numpyy → numpy?");
    expect(ex.todo?.[0]).toContain("numpyy.py must be in the same folder");
    expect(ex.actions).toBeUndefined();
  });

  it("closestModule guesses near misses only", () => {
    expect(closestModule("numpyy")).toBe("numpy");
    expect(closestModule("ramdom")).toBe("random");
    expect(closestModule("maths")).toBe("math");
    expect(closestModule("Random")).toBe("random");
    expect(closestModule("helper")).toBeNull();
    expect(closestModule("foo")).toBeNull();
    expect(closestModule("numpy")).toBeNull();
  });

  it("a dot after a single module is not a missing package", () => {
    const os = run("ModuleNotFoundError: No module named 'os.pth'; 'os' is not a package");
    expect(os.id).toBe("missing-module");
    expect(os.title).toBe("os has no parts that can be imported with a dot");
    expect(os.todo?.[0]).toContain("Write import os, then use os.pth");
    expect(os.todo?.join(" ")).not.toContain("uv add");
    expect(os.actions).toBeUndefined();
    const own = run(
      "ModuleNotFoundError: No module named 'helper.thing'; 'helper' is not a package",
    );
    expect(own.title).toBe("helper has no parts that can be imported with a dot");
    expect(own.actions).toBeUndefined();
  });

  it("a misspelled part after the dot says the parent was found", () => {
    const ex = run("ModuleNotFoundError: No module named 'sklearn.cross_validation'");
    expect(ex.title).toBe("Python found sklearn, but it has no part called cross_validation");
    expect(ex.body[0]).toContain("written for a different version of sklearn");
    expect(ex.todo?.[0]).toContain("letter by letter");
    const own = run("ModuleNotFoundError: No module named 'mypkg.utils'");
    expect(own.title).toBe("Python found mypkg, but it has no part called utils");
    expect(own.body[0]).toContain("utils.py is not inside the mypkg folder");
    expect(own.actions).toBeUndefined();
  });

  it("a package another library asks for goes to the install button", () => {
    const plot = run(
      'ImportError: matplotlib is required for plotting when the default backend "matplotlib" is selected.',
    );
    expect(plot.id).toBe("missing-module");
    expect(plot.title).toBe("matplotlib is not installed yet");
    expect(plot.actions).toEqual([
      { kind: "install", packageName: "matplotlib", moduleName: "matplotlib" },
    ]);
    const excel = run(
      "ImportError: Missing optional dependency 'openpyxl'.  Use pip or conda to install openpyxl.",
    );
    expect(excel.actions).toEqual([
      { kind: "install", packageName: "openpyxl", moduleName: "openpyxl" },
    ]);
  });

  it("a project file named like a module: every wording, 3.9 to 3.14", () => {
    const title =
      "A file in your project is named random.py, so Python loaded it instead of the real random";
    // 3.9 to 3.12, the file itself is random.py.
    const partial = run(
      "AttributeError: partially initialized module 'random' has no attribute 'randint' (most likely due to a circular import)",
    );
    expect(partial.id).toBe("shadowed-module");
    expect(partial.title).toBe(title);
    expect(partial.body[0]).toContain("which is why randint is missing");
    expect(partial.todo?.[0]).toContain("my_random.py");
    // 3.13 and 3.14.
    const renaming = run(
      "AttributeError: module 'random' has no attribute 'randint' (consider renaming '/proj/shadow_other_random/random.py' since it has the same name as the standard library module named 'random' and prevents importing that standard library module)",
    );
    expect(renaming.id).toBe("shadowed-module");
    expect(renaming.title).toBe(title);
    expect(renaming.facts).toEqual([
      { label: "Your file", value: "/proj/shadow_other_random/random.py" },
    ]);
    // from random import randint, 3.9 to 3.12.
    const from = run(
      "ImportError: cannot import name 'randint' from 'random' (/proj/shadow_from_random/random.py)",
    );
    expect(from.id).toBe("shadowed-module");
    expect(from.title).toBe(title);
    // The same, 3.13 and 3.14.
    expect(
      run(
        "ImportError: cannot import name 'randint' from 'random' (consider renaming '/proj/shadow_from_random/random.py' since it has the same name as the standard library module named 'random' and prevents importing that standard library module)",
      ).title,
    ).toBe(title);
    // turtle.py importing from itself, 3.9 to 3.12.
    const turtle = run(
      "ImportError: cannot import name 'Turtle' from partially initialized module 'turtle' (most likely due to a circular import) (/proj/shadow_self_turtle_from/turtle.py)",
    );
    expect(turtle.id).toBe("shadowed-module");
    expect(turtle.body[0]).toContain("which is why Turtle is missing");
    expect(turtle.facts).toEqual([
      { label: "Your file", value: "/proj/shadow_self_turtle_from/turtle.py" },
    ]);
    // 3.13's wording for an installed package (from CPython's source, not captured).
    expect(
      run(
        "AttributeError: module 'numpy' has no attribute 'array' (consider renaming '/home/me/proj/numpy.py' if it has the same name as a library you intended to import)",
      ).id,
    ).toBe("shadowed-module");
  });

  it("two of the student's own files importing each other is not that card", () => {
    expect(
      none(
        "AttributeError: partially initialized module 'helper' has no attribute 'x' (most likely due to a circular import)",
      ),
    ).toBeNull();
  });

  it("before 3.13 the disk says whether a file hides the module", async () => {
    const last = "AttributeError: module 'random' has no attribute 'randint'";
    expect(run(last).id).toBe("bad-attribute");
    const hidden = await probed(last, ["/home/me/proj/random.py"]);
    expect(hidden?.id).toBe("shadowed-module");
    expect(hidden?.title).toContain("named random.py");
    expect(hidden?.where).toEqual({ file: "/home/me/proj/main.py", line: 3 });
    expect(await probed(last, [])).toBeNull();
    // A name missing from the student's own helper.py is just a missing name.
    expect(
      await probed("AttributeError: module 'helper' has no attribute 'x'", [
        "/home/me/proj/helper.py",
      ]),
    ).toBeNull();
  });

  it("cannot import name: 3.9, 3.10, 3.12 and 3.13 wordings", () => {
    const v39 = run(
      "ImportError: cannot import name 'sqroot' from 'math' (/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/lib/python3.9/lib-dynload/math.cpython-39-darwin.so)",
    );
    expect(v39.id).toBe("bad-import-name");
    expect(v39.title).toBe("math has nothing called sqroot to import");
    expect(v39.todo).toEqual(["Check the spelling and capital letters."]);
    expect(run("ImportError: cannot import name 'sqroot' from 'math' (unknown location)").id).toBe(
      "bad-import-name",
    );
    const v312 = run(
      "ImportError: cannot import name 'sqroot' from 'math' (unknown location). Did you mean: 'sqrt'?",
    );
    expect(v312.todo).toEqual(["Python suggests sqrt: probably a typo."]);
    const v313 = run(
      "ImportError: cannot import name 'sqroot' from 'math' (/opt/homebrew/Cellar/python@3.13/3.13.18/Frameworks/Python.framework/Versions/3.13/lib/python3.13/lib-dynload/math.cpython-313-darwin.so). Did you mean: 'sqrt'?",
    );
    expect(v313.todo).toEqual(["Python suggests sqrt: probably a typo."]);
    // A real module's own file is not the student's file.
    expect(
      run(
        "ImportError: cannot import name 'randinty' from 'random' (/usr/lib/python3.12/random.py)",
      ).id,
    ).toBe("bad-import-name");
  });

  it("cannot import name from the student's own file", () => {
    const ex = run(
      "ImportError: cannot import name 'thing' from 'helper' (/proj/import_name_own/helper.py)",
    );
    expect(ex.id).toBe("bad-import-name");
    expect(ex.title).toBe("helper.py has nothing called thing");
    expect(ex.todo?.[0]).toContain("make sure helper.py is saved");
  });
});

describe("names", () => {
  it("unquoted text: with and without Python's suggestion", () => {
    const asText = 'If Sam is meant to be text rather than a variable, put it in quotes: "Sam".';
    // 3.9
    expect(run("NameError: name 'Sam' is not defined").todo).toContain(asText);
    // 3.10 to 3.14
    const ex = run("NameError: name 'Sam' is not defined. Did you mean: 'sum'?");
    expect(ex.todo).toEqual(["Python suggests 'sum': probably a typo.", asText]);
  });

  it("a name one letter from a real one is called a typo, with no talk of quotes", () => {
    const ex = run("NameError: name 'totl' is not defined. Did you mean: 'total'?");
    expect(ex.todo).toEqual(["Python suggests 'total': probably a typo."]);
  });

  it("true, false and none are spelled with a capital", () => {
    // 3.9
    expect(run("NameError: name 'true' is not defined").todo).toEqual([
      "Python spells it True, with a capital letter.",
    ]);
    // 3.10 to 3.14
    expect(run("NameError: name 'true' is not defined. Did you mean: 'True'?").todo).toEqual([
      "Python spells it True, with a capital letter.",
    ]);
    expect(run("NameError: name 'none' is not defined").todo?.[0]).toContain("None");
    expect(run("NameError: name 'false' is not defined").todo?.[0]).toContain("False");
  });

  it("a name assigned inside a function: 3.9 and 3.11 wordings", () => {
    for (const last of [
      "UnboundLocalError: local variable 'count' referenced before assignment",
      "UnboundLocalError: cannot access local variable 'count' where it is not associated with a value",
    ]) {
      const ex = run(last);
      expect(ex.body[0]).toContain("a new, separate variable inside the function");
      expect(ex.todo?.[0]).toContain("def add_one(count): return count + 1");
      expect(ex.todo?.[1]).toContain("starting value above the if");
    }
  });
});

describe("KeyError", () => {
  it("keeps the key as Python printed it", () => {
    const number = run("KeyError: 3");
    expect(number.title).toBe("The dictionary has no key 3");
    expect(number.todo?.[0]).toContain("3 in d");
    expect(number.todo?.[0]).toContain("d.get(3)");
    expect(number.body.join(" ")).toContain("set");
    expect(run("KeyError: (1, 2)").title).toBe("The dictionary has no key (1, 2)");
    expect(run('KeyError: "it\'s"').title).toBe('The dictionary has no key "it\'s"');
  });

  it("an empty key gets a card", () => {
    const ex = run("KeyError: ''");
    expect(ex.id).toBe("missing-key");
    expect(ex.title).toBe("The dictionary has no key '' (an empty string)");
  });

  it("pandas: several columns, drop, and a row label", () => {
    const several = run(`KeyError: "['height'] not in index"`, [`${PANDAS}/frame.py`]);
    expect(several.title).toBe("These columns are not in the table: 'height'");
    expect(several.todo?.[0]).toBe(
      "Add print(df.columns) above this line to see the exact column names.",
    );
    const drop = run(`KeyError: "['age'] not found in axis"`, [`${PANDAS}/frame.py`]);
    expect(drop.title).toBe("drop() did not find 'age'");
    expect(drop.todo?.[0]).toBe("To remove a column write df.drop(columns='age').");
    const row = run("KeyError: 10", [`${PANDAS}/indexing.py`, `${PANDAS}/indexes/range.py`]);
    expect(row.title).toBe("Nothing in the table has the label 10");
    expect(row.todo?.[0]).toContain(".iloc[ ]");
    expect(run("KeyError: 'Age'", [`${PANDAS}/frame.py`]).title).toBe(
      "There is no column named 'Age'",
    );
  });

  it("an empty dictionary is not a missing key", () => {
    const ex = run("KeyError: 'popitem(): dictionary is empty'");
    expect(ex.id).toBe("empty-list");
    expect(ex.title).toBe("The dictionary was empty");
  });
});

describe("lists", () => {
  it("unpacking: too few, too many, and 3.14's count", () => {
    const few = run("ValueError: not enough values to unpack (expected 2, got 1)");
    expect(few.id).toBe("unpacking");
    expect(few.title).toBe("The left side has 2 names but the right side gave 1 value");
    expect(run("ValueError: not enough values to unpack (expected 3, got 2)").title).toBe(
      "The left side has 3 names but the right side gave 2 values",
    );
    // 3.9 to 3.13
    expect(run("ValueError: too many values to unpack (expected 2)").title).toBe(
      "The left side has 2 names but the right side gave more than 2 values",
    );
    // 3.14
    expect(run("ValueError: too many values to unpack (expected 2, got 3)").title).toBe(
      "The left side has 2 names but the right side gave 3 values",
    );
  });

  it("an empty list: pop, choice, max", () => {
    const pop = run("IndexError: pop from empty list");
    expect(pop.id).toBe("empty-list");
    expect(pop.title).toBe("The list was empty");
    expect(pop.todo?.[0]).toContain("print(len(items))");
    // 3.11 to 3.14; 3.9 and 3.10 say "list index out of range".
    expect(run("IndexError: Cannot choose from an empty sequence").body[0]).toContain(
      "random.choice()",
    );
    // 3.9 to 3.11
    expect(run("ValueError: max() arg is an empty sequence").id).toBe("empty-list");
    // 3.12 to 3.14
    expect(run("ValueError: max() iterable argument is empty").body[0]).toContain("max()");
  });

  it("an item that is not there: remove, index before and from 3.14, text", () => {
    const remove = run("ValueError: list.remove(x): x not in list");
    expect(remove.id).toBe("not-in-list");
    expect(remove.title).toBe("The item you asked for is not in the list");
    expect(remove.todo).toEqual(["Check with if x in items: first."]);
    // 3.9 to 3.13
    expect(run("ValueError: 2 is not in list").id).toBe("not-in-list");
    // 3.14
    expect(run("ValueError: list.index(x): x not in list").id).toBe("not-in-list");
    const text = run("ValueError: substring not found");
    expect(text.title).toBe("The text you searched for is not there");
    expect(text.todo?.[0]).toContain("text.find(part)");
  });

  it("positions: text has characters, pop is a list, assignment suggests append", () => {
    const text = run("IndexError: string index out of range");
    expect(text.title).toBe(
      "The piece of text has fewer characters than the position you asked for",
    );
    expect(text.todo?.[0]).toContain("the last valid position is len(x) - 1");
    expect(run("IndexError: pop index out of range").title).toBe(
      "The list has fewer items than the position you asked for",
    );
    expect(run("IndexError: list assignment index out of range").todo?.[1]).toContain(
      "items.append(value)",
    );
  });
});

describe("TypeError", () => {
  it("text or a decimal where a whole number is needed", () => {
    const text = run("TypeError: 'str' object cannot be interpreted as an integer");
    expect(text.id).toBe("whole-number");
    expect(text.title).toBe("A whole number was needed here, but this is text");
    expect(text.todo).toEqual(["Convert first: n = int(input(...))."]);
    const decimal = run("TypeError: 'float' object cannot be interpreted as an integer");
    expect(decimal.title).toBe("A whole number was needed here, but this is a decimal number");
    expect(decimal.todo?.[0]).toContain("//");
    // 3.14's time.sleep('1') accepts decimals, so the advice would be wrong.
    expect(none("TypeError: 'str' object cannot be interpreted as an integer or float")).toBeNull();
  });

  it("brackets after something that is not a function", () => {
    const ex = run("TypeError: 'list' object is not callable");
    expect(ex.id).toBe("not-callable");
    expect(ex.title).toBe("Brackets ( ) were put after something that is not a function");
    expect(ex.body[0]).toContain("is a list");
    expect(ex.body[1]).toContain("items[0] not items(0)");
    expect(run("TypeError: 'int' object is not callable").body[0]).toContain(
      "a whole number (int)",
    );
    expect(run("TypeError: 'str' object is not callable").body[0]).toContain("text (str)");
    // 3.9 to 3.11
    const module = run("TypeError: 'module' object is not callable");
    expect(module.todo?.[0]).toContain("random.randint(1, 6)");
    // 3.12 to 3.14
    expect(
      run("TypeError: 'module' object is not callable. Did you mean: 'random.random(...)'?").id,
    ).toBe("not-callable");
  });

  it("something other than a whole number inside [ ]", () => {
    const text = run("TypeError: list indices must be integers or slices, not str");
    expect(text.id).toBe("bad-subscript");
    expect(text.title).toBe("A position in a list must be a whole number");
    expect(text.body[0]).toContain("int()");
    expect(run("TypeError: list indices must be integers or slices, not float").body[0]).toContain(
      "use // for a whole number",
    );
    expect(run("TypeError: list indices must be integers or slices, not tuple").body[0]).toContain(
      "items[0][1] rather than items[0, 1]",
    );
    // 3.9 and 3.10
    const old = run("TypeError: string indices must be integers");
    expect(old.title).toBe("A position in a piece of text must be a whole number");
    // 3.11 to 3.14
    expect(run("TypeError: string indices must be integers, not 'str'").title).toBe(old.title);
  });

  it("one number, or a function, used like a list", () => {
    const title = "This value is a single number, not a list";
    expect(run("TypeError: 'int' object is not subscriptable").title).toBe(title);
    const loop = run("TypeError: 'int' object is not iterable");
    expect(loop.id).toBe("not-a-list");
    expect(loop.title).toBe(title);
    expect(loop.todo?.[0]).toContain("for i in range(5):");
    expect(run("TypeError: object of type 'int' has no len()").title).toBe(title);
    expect(run("TypeError: cannot unpack non-iterable int object").title).toBe(title);
    const fn = run("TypeError: 'function' object is not subscriptable");
    expect(fn.title).toBe("Square brackets [ ] were put after a function");
    expect(
      run("TypeError: 'builtin_function_or_method' object is not subscriptable").todo?.[0],
    ).toContain("input('name'), not input['name']");
    // None keeps its own card.
    expect(run("TypeError: cannot unpack non-iterable NoneType object").id).toBe("none-used");
    expect(run("TypeError: 'NoneType' object is not subscriptable").id).toBe("none-used");
  });

  it("a list plus a single item", () => {
    const ex = run('TypeError: can only concatenate list (not "int") to list');
    expect(ex.id).toBe("list-concat");
    expect(ex.todo).toEqual(["To add one item use items.append(x) or items + [x]."]);
    // Text plus a number keeps its own card.
    expect(run('TypeError: can only concatenate str (not "int") to str').id).toBe("bad-types");
  });

  it("a list as a dictionary key: before and from 3.14", () => {
    const old = run("TypeError: unhashable type: 'list'");
    expect(old.id).toBe("unhashable");
    expect(old.title).toBe("A list cannot be a dictionary key or a set member");
    expect(old.todo?.[0]).toContain("(1, 2)");
    expect(run("TypeError: cannot use 'list' as a dict key (unhashable type: 'list')").title).toBe(
      old.title,
    );
  });

  it("text and tuples cannot be changed in place", () => {
    const text = run("TypeError: 'str' object does not support item assignment");
    expect(text.id).toBe("immutable");
    expect(text.title).toBe("Text cannot be changed in place");
    expect(run("TypeError: 'tuple' object does not support item assignment").title).toBe(
      "A tuple cannot be changed after it is made",
    );
  });

  it("a comparison with the number first", () => {
    expect(run("TypeError: '<' not supported between instances of 'int' and 'str'").id).toBe(
      "bad-types",
    );
    expect(run("TypeError: '>=' not supported between instances of 'float' and 'str'").id).toBe(
      "bad-types",
    );
    expect(run("TypeError: '>' not supported between instances of 'str' and 'int'").id).toBe(
      "bad-types",
    );
    expect(run("TypeError: '>' not supported between instances of 'NoneType' and 'int'").id).toBe(
      "none-used",
    );
  });
});

describe("calls with the wrong values", () => {
  it("a plain function is not told about self first", () => {
    const ex = run("TypeError: f() takes 1 positional argument but 2 were given");
    expect(ex.id).toBe("bad-arity");
    expect(ex.title).toBe("f() was given 2 values but its def line accepts 1");
    expect(ex.body[0]).toBe(
      "The call passes 2 values; the line def f(...) lists 1 name in its brackets.",
    );
    expect(ex.body[0]).not.toContain("self");
    expect(ex.todo?.[0]).toBe("Make the call and the def line agree.");
    // Python 3.9 prints a method's name without its class, so the hint stays, second.
    expect(ex.todo?.[1]).toBe(
      "If f is written inside a class, its def line needs self first: def f(self, …).",
    );
    const zero = run("TypeError: f() takes 0 positional arguments but 1 was given");
    expect(zero.title).toBe("f() was given 1 value but its def line accepts none");
  });

  it("a method: 3.9 without the class name, 3.10 and later with it", () => {
    // 3.9
    const old = run("TypeError: m() takes 0 positional arguments but 1 was given");
    expect(old.todo?.[1]).toContain("def m(self, …)");
    // 3.10 to 3.14
    const ex = run("TypeError: A.m() takes 0 positional arguments but 1 was given");
    expect(ex.title).toBe("A.m() was given one value more than its def line accepts");
    expect(ex.body[0]).toContain("def m(self, ...)");
    expect(ex.body[0]).toContain("The def line accepts none.");
  });

  it("missing values, singular and plural", () => {
    const one = run("TypeError: f() missing 1 required positional argument: 'b'");
    expect(one.title).toBe("f() needs a value for b");
    expect(one.body[0]).toBe("The def line for f lists b, and the call did not pass it.");
    const two = run("TypeError: f() missing 2 required positional arguments: 'a' and 'b'");
    expect(two.title).toBe("f() needs values for a and b");
    expect(two.body[0]).toContain("did not pass them");
  });

  it("__init__: 3.9 and 3.10 wordings, and a method called on its class", () => {
    // 3.9
    expect(run("TypeError: __init__() missing 1 required positional argument: 'n'").title).toBe(
      "__init__() needs a value for n",
    );
    // 3.10 to 3.14
    const ex = run("TypeError: A.__init__() missing 1 required positional argument: 'n'");
    expect(ex.title).toBe("A(...) needs a value for n");
    expect(ex.body[0]).toContain("in the brackets after the class name");
    const onClass = run("TypeError: A.m() missing 1 required positional argument: 'self'");
    expect(onClass.title).toBe(
      "A.m() was called on the class A itself, not on an object made from it",
    );
  });

  it("a name the def line does not have", () => {
    const ex = run("TypeError: f() got an unexpected keyword argument 'b'");
    expect(ex.id).toBe("bad-arity");
    expect(ex.title).toBe("f() has no b on its def line");
    // 3.12 and later add a suggestion when a name is close.
    expect(
      run("TypeError: greet() got an unexpected keyword argument 'nmae'. Did you mean 'name'?")
        .todo,
    ).toEqual(["Python suggests name: probably a typo."]);
  });

  it("built-in functions word it their own way", () => {
    const len = run("TypeError: len() takes exactly one argument (0 given)");
    expect(len.id).toBe("bad-arity");
    expect(len.title).toBe("len() needs exactly 1 value in its brackets but was given none");
    expect(run("TypeError: len() takes exactly one argument (2 given)").title).toBe(
      "len() needs exactly 1 value in its brackets but was given 2",
    );
    const input = run("TypeError: input expected at most 1 argument, got 2");
    expect(input.title).toBe("input() needs at most 1 value in its brackets but was given 2");
    expect(input.todo?.[0]).toContain("f-string");
  });
});

describe("text that is not a number", () => {
  it("Python's double quotes and numpy 2's wrapper", () => {
    const quoted = run('ValueError: invalid literal for int() with base 10: "it\'s"');
    expect(quoted.id).toBe("bad-number");
    expect(quoted.title).toBe('int() was given text that is not a number: "it\'s"');
    const np = run("ValueError: could not convert string to float: np.str_('a')");
    expect(np.title).toBe("float() was given text that is not a number: 'a'");
  });

  it("a decimal given to int(), and a decimal comma", () => {
    const ex = run("ValueError: invalid literal for int() with base 10: '12.5'");
    expect(ex.title).toBe("int() cannot read a number with a decimal point: '12.5'");
    expect(ex.todo).toEqual([
      "Use float() for decimals, or int(float(text)) to drop the part after the point.",
    ]);
    expect(run("ValueError: could not convert string to float: '1,5'").todo?.[0]).toContain(
      "text.replace(',', '.')",
    );
  });

  it("text in a column handed to a model", () => {
    const ex = run("ValueError: could not convert string to float: 'Leeds'", [SKLEARN]);
    expect(ex.id).toBe("bad-number");
    expect(ex.title).toBe("A column contains text ('Leeds') where numbers are needed");
    expect(ex.todo?.[1]).toContain("pd.get_dummies");
    expect(ex.todo?.join(" ")).not.toContain("input()");
    expect(
      run("ValueError: invalid literal for int() with base 10: 'Leeds'", [`${PANDAS}/generic.py`])
        .title,
    ).toBe(ex.title);
    // The same text typed at an input() keeps the everyday card.
    expect(run("ValueError: could not convert string to float: 'Leeds'").title).toBe(
      "float() was given text that is not a number: 'Leeds'",
    );
  });
});

describe("wrong attribute", () => {
  it("names the kind of value in words, with a or an", () => {
    expect(run("AttributeError: 'int' object has no attribute 'append'").title).toBe(
      "A whole number (int) has no .append",
    );
    expect(run("AttributeError: 'str' object has no attribute 'append'").title).toBe(
      "Text (str) has no .append",
    );
    expect(run("AttributeError: 'A' object has no attribute 'x'").title).toBe("An A has no .x");
    expect(run("AttributeError: type object 'A' has no attribute 'x'").title).toBe(
      "The class A has no .x",
    );
    expect(run("AttributeError: 'numpy.ndarray' object has no attribute 'append'").title).toBe(
      "A numpy array has no .append",
    );
  });

  it("knows the usual mix-ups", () => {
    const todo = (last: string) => run(`AttributeError: ${last}`).todo;
    expect(todo("'list' object has no attribute 'add'")).toEqual([
      "Lists use append: items.append(x).",
    ]);
    expect(todo("'list' object has no attribute 'push'")).toEqual([
      "Lists use append: items.append(x).",
    ]);
    expect(todo("'list' object has no attribute 'length'")?.[0]).toContain("len(items)");
    expect(todo("'str' object has no attribute 'append'")?.[0]).toContain("joined with +");
    expect(todo("'tuple' object has no attribute 'append'")?.[0]).toContain("use a list");
    expect(todo("'dict' object has no attribute 'append'")?.[0]).toContain("d[key] = value");
    expect(todo("'list' object has no attribute 'shape'")?.[0]).toContain("np.array(x)");
    expect(todo("'DataFrame' object has no attribute 'append'")?.[0]).toContain("pd.concat");
    expect(todo("'Series' object has no attribute 'upper'")?.[0]).toContain(
      "df['name'].str.upper()",
    );
    expect(todo("'DataFrame' object has no attribute 'height'")?.[0]).toContain(
      "print(df.columns)",
    );
  });

  it("otherwise: Python's suggestion from 3.10, the general advice on 3.9", () => {
    // 3.9
    expect(run("AttributeError: 'str' object has no attribute 'uper'").todo).toEqual([
      "Check the spelling after the dot. Add print(type(x)) above this line to see what kind of value x really is.",
    ]);
    // 3.10 to 3.14
    expect(
      run("AttributeError: 'str' object has no attribute 'uper'. Did you mean: 'upper'?").todo,
    ).toEqual(["Python suggests .upper: probably a typo."]);
  });
});

describe("syntax", () => {
  function syntax(last: string) {
    const croak = parseCroak(
      `  File "/home/me/proj/a.py", line 3\n    x = (1, 2]\n             ^\n${last}\n`,
    );
    if (!croak) throw new Error("did not parse");
    const ex = explain(croak, CTX);
    if (!ex) throw new Error("no explanation");
    return ex;
  }

  it("= on its own: a comparison, or a left side that is not a name", () => {
    const compare = "A single = was used where a comparison == was probably meant (line 3)";
    // if x = 1: on 3.10 to 3.14 (3.9 says only "invalid syntax").
    expect(
      syntax("SyntaxError: invalid syntax. Maybe you meant '==' or ':=' instead of '='?").title,
    ).toBe(compare);
    expect(syntax("SyntaxError: cannot assign to comparison").title).toBe(compare);
    const name = "The left side of a single = must be a name (line 3)";
    for (const last of [
      // 3.9
      "SyntaxError: cannot assign to literal",
      "SyntaxError: cannot assign to function call",
      "SyntaxError: cannot assign to operator",
      // 3.10 to 3.14
      "SyntaxError: cannot assign to literal here. Maybe you meant '==' instead of '='?",
      "SyntaxError: cannot assign to function call here. Maybe you meant '==' instead of '='?",
      "SyntaxError: cannot assign to expression here. Maybe you meant '==' instead of '='?",
    ]) {
      const ex = syntax(last);
      expect(ex.title).toBe(name);
      expect(ex.body[0]).toContain("{'a': 1}");
    }
  });

  it("else if and unquoted text get a hint on the rule they land on", () => {
    expect(syntax("SyntaxError: expected ':'").body[0]).toContain(
      "If the line says else if, Python spells that elif.",
    );
    expect(syntax("SyntaxError: invalid syntax. Perhaps you forgot a comma?").body[0]).toContain(
      'print("hello world")',
    );
  });

  it("the fallback says where to look without words the reader has not met", () => {
    const ex = syntax("SyntaxError: invalid syntax");
    expect(ex.body[0]).toContain("The ^ under the code shows where it gave up");
    expect(ex.body[0]).not.toMatch(/runtime|traceback/);
    expect(ex.todo?.[0]).toContain("a missing colon at the end of an if / for / while / def line");
  });

  it("an unindented block: 3.9 without the line, 3.10 and later with it", () => {
    // 3.9
    const old = syntax("IndentationError: expected an indented block");
    expect(old.title).toBe("The line after a colon must be indented (line 3)");
    expect(old.body[0]).toBe(
      "The line above ends with a colon, so the lines that belong to it must start four spaces further right.",
    );
    // 3.10 to 3.14
    const ex = syntax(
      "IndentationError: expected an indented block after function definition on line 1",
    );
    expect(ex.title).toBe(old.title);
    expect(ex.body[0]).toContain("after the function definition on line 1");
  });

  it("brackets that do not pair up", () => {
    const extra = syntax("SyntaxError: unmatched ')'");
    expect(extra.title).toBe("There is a closing bracket with no opening one (line 3)");
    expect(extra.body[0]).toContain("The ) on this line");
    const pair = syntax(
      "SyntaxError: closing parenthesis ']' does not match opening parenthesis '('",
    );
    expect(pair.title).toBe("The brackets do not pair up (line 3)");
    expect(pair.body[0]).toContain("A ( was closed with ].");
  });

  it("return and break outside their block, def without brackets", () => {
    const ret = syntax("SyntaxError: 'return' outside function");
    expect(ret.title).toBe("return is used outside a function (line 3)");
    expect(ret.todo?.[0]).toContain("indentation");
    expect(syntax("SyntaxError: 'break' outside loop").title).toBe(
      "break or continue is used outside a loop (line 3)",
    );
    // 3.11 to 3.14; 3.9 and 3.10 say only "invalid syntax".
    expect(syntax("SyntaxError: expected '('").title).toBe(
      "def needs brackets after the function's name (line 3)",
    );
  });

  it("3.14 names the keyword it thinks was meant", () => {
    const ex = syntax("SyntaxError: invalid syntax. Did you mean 'if'?");
    expect(ex.title).toBe("A keyword is misspelled or has a capital letter (line 3)");
    expect(ex.body[0]).toContain("Python suggests writing if instead.");
  });

  it("an unclosed string: every wording", () => {
    for (const last of [
      // 3.9
      "SyntaxError: EOL while scanning string literal",
      "SyntaxError: EOF while scanning triple-quoted string literal",
      // 3.10 to 3.14
      "SyntaxError: unterminated string literal (detected at line 1)",
      "SyntaxError: unterminated triple-quoted string literal (detected at line 2)",
      // 3.12 to 3.14
      "SyntaxError: unterminated f-string literal (detected at line 2)",
    ]) {
      expect(syntax(last).title).toBe("A string is missing its closing quote (line 3)");
    }
  });

  it("a number that runs into a name is still its own rule", () => {
    expect(syntax("SyntaxError: invalid decimal literal").title).toContain(
      "number runs straight into",
    );
  });
});

describe("files", () => {
  const SAVE = "FileNotFoundError: [Errno 2] No such file or directory: 'out/scores.csv'";

  it("saving into a folder that does not exist", async () => {
    const ex = await probed(SAVE, []);
    expect(ex?.id).toBe("missing-file");
    expect(ex?.title).toBe("The folder out does not exist");
    expect(ex?.body.join(" ")).toContain("Python creates new files, but not the folders");
    expect(ex?.todo?.[0]).toContain("os.makedirs('out', exist_ok=True)");
  });

  it("a folder that is there keeps the ordinary card", async () => {
    const ex = await probed(SAVE, ["/home/me/proj/out"]);
    expect(ex?.title).toBe("Python could not find the file out/scores.csv");
    expect(ex?.body[1]).toContain("Nothing named out/scores.csv");
    // A bare file name has no folder to be missing.
    const bare = await probed(
      "FileNotFoundError: [Errno 2] No such file or directory: 'data.txt'",
      [],
    );
    expect(bare?.title).toBe("Python could not find the file data.txt");
  });

  it("says where a bare file name is looked for", () => {
    expect(run(SAVE).body[0]).toBe(
      "A file name on its own is looked for in the folder the program runs in (shown below), which is not always the folder the .py file is in.",
    );
  });

  it("a folder, a file opened for reading, a closed file", () => {
    const folder = run("IsADirectoryError: [Errno 21] Is a directory: 'data'");
    expect(folder.id).toBe("file-mode");
    expect(folder.title).toBe("data is a folder, not a file");
    const reading = run("io.UnsupportedOperation: not writable");
    expect(reading.id).toBe("file-mode");
    expect(reading.title).toBe("The file was opened for reading, so it cannot be written to");
    expect(reading.todo?.[0]).toContain("open(name, 'w')");
    const closed = run("ValueError: I/O operation on closed file.");
    expect(closed.title).toBe("The file was already closed");
    expect(closed.todo?.[0]).toContain("inside the with block");
  });

  it("a file that is not UTF-8", () => {
    const ex = run(
      "UnicodeDecodeError: 'utf-8' codec can't decode byte 0xe9 in position 3: invalid continuation byte",
    );
    expect(ex.id).toBe("text-encoding");
    expect(ex.title).toBe(
      "The file is not saved as UTF-8 text, so Python could not read some characters",
    );
    expect(ex.todo?.[0]).toContain("encoding='cp1252'");
    // Through pd.read_csv.
    expect(
      run(
        "UnicodeDecodeError: 'utf-8' codec can't decode byte 0xe9 in position 3: unexpected end of data",
        [`${PANDAS}/../io/parsers/readers.py`],
      ).id,
    ).toBe("text-encoding");
    const utf16 = run(
      "UnicodeDecodeError: 'utf-8' codec can't decode byte 0xff in position 0: invalid start byte",
    );
    expect(utf16.todo?.[0]).toContain("encoding='utf-16'");
    // Windows, where open() does not default to UTF-8 (not captured: no Windows run).
    const windows = run(
      "UnicodeDecodeError: 'charmap' codec can't decode byte 0x9d in position 12: character maps to <undefined>",
    );
    expect(windows.todo?.[0]).toContain("encoding='utf-8'");
  });
});

describe("the rest", () => {
  it("KeyboardInterrupt is not a mistake in the code", () => {
    const ex = run("KeyboardInterrupt");
    expect(ex.id).toBe("interrupted");
    expect(ex.title).toBe("The program was stopped before it finished");
    expect(ex.body[0]).toContain("Nothing is wrong with the code");
  });

  it("existing cards in plainer words", () => {
    const none = run("TypeError: 'NoneType' object is not subscriptable");
    expect(none.body[0]).toMatch(/^None is Python's word for "no value"\./);
    const rec = run("RecursionError: maximum recursion depth exceeded");
    expect(rec.body[0]).toContain("called itself over and over (about 1000 times)");
    expect(rec.body[0]).not.toContain("base case");
    const eof = run("EOFError: EOF when reading a line");
    expect(eof.body[0]).toContain("in the Output panel with a box next to it");
    expect(eof.body[0]).not.toContain("stdin");
    expect(eof.todo).toEqual([
      "Run again, click the box next to the question, type your answer, and press Enter.",
    ]);
    const module = run("ModuleNotFoundError: No module named 'numpy'");
    expect(module.title).toBe("numpy is not installed yet");
    expect(module.body[0]).toBe(
      "numpy is an add-on package. It has to be installed once before import numpy works, and it is not installed for the Python this project uses.",
    );
  });
});
