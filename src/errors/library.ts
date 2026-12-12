/**
 * The errors students hit most, explained in plain words. Each entry pulls
 * the details out of the real message with a regex and says what happened,
 * what to look at, and, where SPAWN can help, what button to offer.
 *
 * Everything here is pure and rule-based; `match.ts` runs the list in order
 * and the first match wins. The other entries live in `libraryFiles.ts`,
 * `libraryImports.ts`, `librarySyntax.ts`, `libraryValues.ts`,
 * `libraryTypes.ts`, `libraryLists.ts`, `libraryData.ts`, `shapes.ts` and
 * `libraryMl.ts`.
 */

import { define } from "./entry";
import { throughLibrary } from "./frames";
import { closestModule, distance, packageFor } from "./packages";
import type { Explanation } from "./types";

function quote(name: string): string {
  return `'${name}'`;
}

// 1. Missing module ----------------------------------------------------------

interface MissingModule {
  module: string;
  /** `os` in "No module named 'os.pth'; 'os' is not a package". */
  notPackage: string | null;
  /** Named by a library as something it needs, not typed by the student. */
  optional: boolean;
}

const missingModule = define<MissingModule>({
  id: "missing-module",
  matches(type, message) {
    if (type !== "ModuleNotFoundError" && type !== "ImportError") return null;
    const m = /^No module named '?([\w.]+)'?(?:; '([\w.]+)' is not a package)?/.exec(message);
    if (m?.[1]) return { module: m[1], notPackage: m[2] ?? null, optional: false };
    // pandas and friends, asking for a package they only need for one job.
    const optional =
      /Missing optional dependency '([\w.-]+)'/.exec(message) ??
      /^(\w+) is required for plotting/.exec(message);
    return optional?.[1] ? { module: optional[1], notPackage: null, optional: true } : null;
  },
  describe({ module, notPackage, optional }) {
    if (notPackage !== null) {
      const rest = module.startsWith(`${notPackage}.`)
        ? module.slice(notPackage.length + 1)
        : module;
      return {
        id: "missing-module",
        title: `${notPackage} has no parts that can be imported with a dot`,
        body: [
          `${notPackage} is a single module (one file), so nothing can be imported from inside it by writing import ${module}.`,
        ],
        todo: [
          `Write import ${notPackage}, then use ${notPackage}.${rest} in the code. If that name does not exist either, check its spelling.`,
        ],
      };
    }
    const guess = packageFor(module);
    if (guess.packageName === null) {
      return {
        id: "missing-module",
        title: `${guess.module} is part of Python itself, but this Python was set up without it`,
        body: [
          `${guess.module} is not a package that can be installed. It comes with Python, and the Python this project uses was set up without it.`,
        ],
        todo: ["Select a different Python Interpreter from the status bar, or reinstall Python."],
      };
    }
    const named =
      guess.packageName === guess.module
        ? ""
        : ` The package that provides it is called ${guess.packageName}.`;
    if (optional) {
      // The name comes from the library's own message, not from a line the
      // student typed, so it is not a typo and the button is safe to offer.
      return {
        id: "missing-module",
        title: `${guess.module} is not installed yet`,
        body: [
          `This line uses a feature that needs one more add-on package, ${guess.module}. It is not installed for the Python this project uses.${named}`,
        ],
        todo: [],
        actions: [{ kind: "install", packageName: guess.packageName, moduleName: guess.module }],
      };
    }
    if (module.includes(".")) {
      // Python only names the part after a dot once it has found the part
      // before it, so the parent is there and installing it changes nothing.
      const cut = module.lastIndexOf(".");
      const parent = module.slice(0, cut);
      const child = module.slice(cut + 1);
      const found: Explanation = {
        id: "missing-module",
        title: `Python found ${parent}, but it has no part called ${child}`,
        body: [
          guess.known
            ? `Python found ${parent} but not ${module}. Either the name after the dot is misspelled, or the example was written for a different version of ${guess.module}.`
            : `Python found ${parent} but not ${module}. Either the name after the dot is misspelled, or ${child}.py is not inside the ${parent} folder.`,
        ],
        todo: [
          guess.known
            ? "Compare the import line with the library's documentation, letter by letter."
            : `Compare the import line with the names of the files in ${parent}, letter by letter.`,
        ],
      };
      // No install button: Python only names a dotted module when it found
      // the parent, so the package is already installed and installing it
      // again changes nothing.
      return found;
    }
    if (!guess.known) {
      // No one-click install for a name SPAWN does not know: a typo such as
      // `sklern` would install whatever package happens to own that name.
      const close = closestModule(guess.module);
      return {
        id: "missing-module",
        title: `${guess.module} isn't installed, or the name is misspelled`,
        body: [
          `Python looked for something called ${guess.module} to import and did not find it, neither among your own files nor among the installed packages.`,
        ],
        todo: [
          `Check the spelling of the import line first${close ? ` (${guess.module} → ${close}?)` : ""}. If ${guess.module} is one of your own files, ${guess.module}.py must be in the same folder as this file.`,
          `If it is an add-on package, it has to be installed before the import works. Look up its exact name first (the name to install is not always the name to import), then run this in the project folder: uv add ${guess.packageName}`,
        ],
      };
    }
    return {
      id: "missing-module",
      title: `${guess.module} is not installed yet`,
      body: [
        `${guess.module} is an add-on package. It has to be installed once before import ${guess.module} works, and it is not installed for the Python this project uses.${named}`,
      ],
      todo: [],
      actions: [{ kind: "install", packageName: guess.packageName, moduleName: guess.module }],
    };
  },
  async probe({ module, notPackage, optional }, context, fs) {
    // An unknown name that is a file in the project is the student's own
    // module (tests/test_x.py importing solution.py from the root). The
    // install button would fetch an unrelated package of that name from PyPI.
    if (notPackage !== null || optional || module.includes(".")) return null;
    const guess = packageFor(module);
    if (guess.known || guess.packageName === null) return null;
    const top = guess.module;
    for (const dir of new Set([context.projectRoot, context.cwd])) {
      if (!dir) continue;
      const own =
        (await fs.exists(fs.join(dir, `${top}.py`))) || (await fs.exists(fs.join(dir, top)));
      if (!own) continue;
      return {
        id: "missing-module",
        title: `${top} is your own module, but Python cannot see it from this file`,
        body: [
          `${top} is in ${dir}. Python looks for imports in the folder of the file you run and in the installed packages, not in the project as a whole. Installing a package called ${guess.packageName} would not help.`,
        ],
        todo: [`Move the file you run next to ${top}, or run a file that sits beside it.`],
      };
    }
    return null;
  },
});

// 6. Undefined name ----------------------------------------------------------

interface UndefinedName {
  name: string;
  suggestion: string | null;
  local: boolean;
}

/** `true`, `FALSE`, `none`: the three words Python spells with one capital. */
function capitalised(name: string): string | null {
  const proper = { true: "True", false: "False", none: "None" }[name.toLowerCase()];
  return proper !== undefined && proper !== name ? proper : null;
}

const undefinedName = define<UndefinedName>({
  id: "undefined-name",
  matches(type, message) {
    if (type === "NameError") {
      const m = /^name '([^']+)' is not defined(?:\. Did you mean: '([^']+)'\?)?/.exec(message);
      return m?.[1] ? { name: m[1], suggestion: m[2] ?? null, local: false } : null;
    }
    if (type === "UnboundLocalError") {
      const m =
        /^(?:cannot access local variable '([^']+)'|local variable '([^']+)' referenced before assignment)/.exec(
          message,
        );
      const name = m?.[1] ?? m?.[2];
      return name ? { name, suggestion: null, local: true } : null;
    }
    return null;
  },
  describe({ name, suggestion, local }, context) {
    if (local) {
      return {
        id: "undefined-name",
        title: `${name} is used inside a function before it has a value there`,
        body: [
          `A function can read a variable from outside, but as soon as it assigns to that name (${name} = …, ${name} += 1) Python treats it as a new, separate variable inside the function, and that one has no value yet.`,
        ],
        todo: [
          `If ${name} was created outside the function, give the function the value and hand the result back: def add_one(${name}): return ${name} + 1, then ${name} = add_one(${name}).`,
          `If ${name} is only set inside an if, give it a starting value above the if.`,
        ],
      };
    }
    const inConsole = context.consoleVariables.some((v) => v.name === name);
    if (inConsole && context.source === "run") {
      return {
        id: "undefined-name",
        title: `${name} exists in the Interactive Console but not in this file`,
        body: [
          `A run with F5 starts a fresh Python process, which knows nothing the console has. Define ${name} in the file before you use it.`,
        ],
      };
    }
    const body = [
      `Python reached a name it has never seen. Names are only known after the line that creates them has run.`,
    ];
    const proper = capitalised(name);
    if (proper) {
      return {
        id: "undefined-name",
        title: `Nothing called ${name} has been defined yet`,
        body,
        todo: [`Python spells it ${proper}, with a capital letter.`],
      };
    }
    const asText = `If ${name} is meant to be text rather than a variable, put it in quotes: "${name}".`;
    // One letter away from a real name (totl, total) is a slip of the
    // finger, and talk of quotes would only distract. Further away (Sam,
    // sum) the suggestion is a guess, and unquoted text is as likely.
    const slip = suggestion !== null && distance(name, suggestion, 1) <= 1;
    const todo = suggestion
      ? slip
        ? [`Python suggests ${quote(suggestion)}: probably a typo.`]
        : [`Python suggests ${quote(suggestion)}: probably a typo.`, asText]
      : [
          "Check the spelling, including capital letters.",
          `Make sure the line that creates ${name} runs before this one, and is not inside a function or an if that did not run.`,
          asText,
        ];
    if (!suggestion && context.source === "console") {
      todo.push(
        `In the Interactive Console, a cell only knows what earlier cells have run. Run the cell that defines ${name} first.`,
      );
    }
    return {
      id: "undefined-name",
      title: `Nothing called ${name} has been defined yet`,
      body,
      todo,
    };
  },
});

// 7. Missing key or column ---------------------------------------------------

interface MissingKey {
  /** The key as Python printed it: `'age'` with its quotes, `3` without. */
  key: string;
  pandas: boolean;
  /** Through `.loc[ ]`, which looks rows up by label. */
  byLabel: boolean;
}

const missingKey = define<MissingKey>({
  id: "missing-key",
  matches(type, message, frames) {
    if (type !== "KeyError" || message === "") return null;
    return {
      key: message,
      pandas: throughLibrary(frames, "pandas"),
      byLabel: frames.some((f) => /pandas[\\/]core[\\/]indexing\.py$/.test(f.file)),
    };
  },
  describe({ key, pandas, byLabel }, context) {
    if (pandas) {
      const frame = context.consoleVariables.find((v) => /DataFrame/.test(v.type));
      const hint = frame
        ? `The Interactive Console holds a DataFrame, ${frame.name}: print ${frame.name}.columns to see its column names.`
        : "Add print(df.columns) above this line to see the exact column names.";
      const exact = `Column names must match exactly, including capital letters, spaces and underscores.`;
      const several =
        /^"?\[(.*)\] not in index"?$/.exec(key) ?? /^"?None of \[Index\(\[(.*?)\]/.exec(key);
      if (several?.[1]) {
        return {
          id: "missing-key",
          title: `These columns are not in the table: ${several[1]}`,
          body: [exact],
          todo: [hint],
        };
      }
      const dropped = /^"?\[(.*)\] not found in axis"?$/.exec(key);
      if (dropped?.[1]) {
        return {
          id: "missing-key",
          title: `drop() did not find ${dropped[1]}`,
          body: [
            `Unless it is told otherwise, drop() looks for a row with that label, not a column.`,
          ],
          todo: [
            `To remove a column write df.drop(columns=${dropped[1]}).`,
            `If you already did, the table has no column with exactly that name. ${hint}`,
          ],
        };
      }
      if (byLabel) {
        return {
          id: "missing-key",
          title: `Nothing in the table has the label ${key}`,
          body: [
            `.loc[ ] finds rows by their label, the value at the far left when the table is printed, and columns by their name. It does not count positions.`,
          ],
          todo: [
            "To pick a row by its position, counting from 0, use .iloc[ ] instead.",
            "Add print(df.index) above this line to see the row labels the table really has.",
          ],
        };
      }
      return {
        id: "missing-key",
        title: `There is no column named ${key}`,
        body: [exact],
        todo: [hint],
      };
    }
    const empty = key === "''" || key === '""';
    return {
      id: "missing-key",
      title: `The dictionary has no key ${key}${empty ? " (an empty string)" : ""}`,
      body: [
        empty
          ? "The key that was looked up is text with nothing in it. Usually nothing was typed at an input(), or a line in a file was blank."
          : `Looking up a key that was never added gives this error. Keys are compared exactly: 'Age' and 'age' are different keys, and so are 3 and '3'.`,
        "Removing a value from a set that does not contain it gives the same error.",
      ],
      todo: [`Check with ${key} in d first, or use d.get(${key}) to get None instead of an error.`],
    };
  },
});

// 8. Index out of range ------------------------------------------------------

interface BadIndex {
  what: string;
  index: number | null;
  size: number | null;
  axis: string | null;
  /** `items[0] = x` on a list that has no position 0 yet. */
  assignment: boolean;
}

const badIndex = define<BadIndex>({
  id: "bad-index",
  matches(type, message) {
    if (type !== "IndexError") return null;
    const plain = /^(list|tuple|string|list assignment|range object|pop) index out of range/.exec(
      message,
    );
    if (plain?.[1]) {
      const what = { "list assignment": "list", "range object": "range", pop: "list" }[plain[1]];
      return {
        what: what ?? plain[1],
        index: null,
        size: null,
        axis: null,
        assignment: plain[1] === "list assignment",
      };
    }
    const numbered =
      /^index (-?\d+) is out of bounds for (?:axis|dimension) (\d+) with size (\d+)/.exec(message);
    if (numbered?.[1] && numbered[2] && numbered[3]) {
      return {
        what: "array",
        index: Number(numbered[1]),
        size: Number(numbered[3]),
        axis: numbered[2],
        assignment: false,
      };
    }
    return null;
  },
  describe({ what, index, size, axis, assignment }) {
    const facts =
      index !== null && size !== null
        ? [
            { label: "Asked for", value: `position ${index}${axis ? ` on axis ${axis}` : ""}` },
            { label: "Available", value: `${size} items, positions 0 to ${size - 1}` },
          ]
        : [];
    const text = what === "string";
    const items = text ? "characters" : "items";
    const thing = text ? "piece of text" : what;
    const todo = [
      `Print len(x) just above this line: the last valid position is len(x) - 1, and an empty ${thing} has no positions at all.`,
    ];
    if (assignment) {
      todo.push(
        "items[0] = value only replaces an item that is already there. To add a new one to the end, use items.append(value).",
      );
    }
    return {
      id: "bad-index",
      title: `The ${thing} has fewer ${items} than the position you asked for`,
      body: [
        `Positions start at 0, so a ${thing} with n ${items} has positions 0 to n-1. Asking for n, or for anything past the end, gives this error.`,
      ],
      facts,
      todo,
    };
  },
});

// 9. None where a value was expected -----------------------------------------

interface NoneUsed {
  tried: string;
}

const noneUsed = define<NoneUsed>({
  id: "none-used",
  matches(type, message) {
    if ((type !== "TypeError" && type !== "AttributeError") || !/NoneType/.test(message))
      return null;
    if (/not subscriptable/.test(message)) return { tried: "index it with [ ]" };
    if (/not iterable/.test(message)) return { tried: "loop over it" };
    if (/not callable/.test(message)) return { tried: "call it like a function" };
    if (/has no len/.test(message)) return { tried: "take its length" };
    const attr = /has no attribute '([^']+)'/.exec(message);
    if (attr?.[1]) return { tried: `use .${attr[1]} on it` };
    return { tried: "use it in a calculation" };
  },
  describe({ tried }) {
    return {
      id: "none-used",
      title: "Something here is None, not the value you expected",
      body: [
        `None is Python's word for "no value". A variable holds None and the code tried to ${tried}. None is what a function returns when it has no return statement, and what methods like list.sort() or random.shuffle() return: they change the list in place and give back None.`,
      ],
      todo: [
        "Find which name is None (print it just before this line) and follow it back to where it was assigned.",
      ],
    };
  },
});

// 10. Division by zero, recursion --------------------------------------------

const divisionByZero = define<true>({
  id: "division-by-zero",
  matches: (type) => (type === "ZeroDivisionError" ? true : null),
  describe: () => ({
    id: "division-by-zero",
    title: "Something was divided by zero",
    body: [
      "The value on the right of / , // or % was 0. Often it is a total that is still 0, or the average of an empty list.",
    ],
    todo: ["Print the divisor before this line, and handle the empty or zero case first."],
  }),
});

const recursion = define<true>({
  id: "recursion",
  matches: (type, message) =>
    type === "RecursionError" && /maximum recursion depth exceeded/.test(message) ? true : null,
  describe: () => ({
    id: "recursion",
    title: "A function kept calling itself and never stopped",
    body: [
      "A function called itself over and over (about 1000 times) until Python stopped it. Check for a function that calls its own name by accident, or one that calls itself with no condition that ever lets it stop.",
    ],
    todo: [
      "The error text above repeats one function's name many times: that is the one. Give it an if that returns without calling itself again, and make sure every call gets closer to that if.",
    ],
  }),
});

// 11. Stopped from outside ----------------------------------------------------

const interrupted = define<true>({
  id: "interrupted",
  matches: (type) => (type === "KeyboardInterrupt" ? true : null),
  describe: () => ({
    id: "interrupted",
    title: "The program was stopped before it finished",
    body: [
      "Nothing is wrong with the code; it was interrupted from outside, by the Stop button or by Ctrl+C.",
    ],
    todo: [
      "If you stopped it because it seemed stuck, look for a while loop whose condition never becomes False, or an input() that was waiting for an answer.",
    ],
  }),
});

export {
  badIndex,
  divisionByZero,
  interrupted,
  missingKey,
  missingModule,
  noneUsed,
  recursion,
  undefinedName,
};
