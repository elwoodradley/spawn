/**
 * Text that is not a number, text mixed with numbers, and calls with the
 * wrong number of arguments. Pure, like `library.ts`.
 */
import { count, define } from "./entry";
import { throughLibrary } from "./frames";
import type { Explanation } from "./types";

// 15. Text that is not a number ----------------------------------------------

interface BadNumber {
  target: string;
  text: string;
  /** Raised inside numpy, pandas or scikit-learn: the text is in the data. */
  inData: boolean;
}

const badNumber = define<BadNumber>({
  id: "bad-number",
  matches(type, message, frames) {
    if (type !== "ValueError") return null;
    const inData = ["sklearn", "pandas", "numpy"].some((name) => throughLibrary(frames, name));
    // Python quotes with " when the text holds a ', and numpy 2 wraps it.
    const f = /^could not convert string to float: (?:np\.str_\()?['"](.*)['"]\)?/.exec(message);
    if (f) return { target: "float", text: f[1] ?? "", inData };
    const i = /^invalid literal for int\(\) with base 10: ['"](.*)['"]$/.exec(message);
    if (i) return { target: "int", text: i[1] ?? "", inData };
    return null;
  },
  describe({ target, text, inData }) {
    const empty = text.trim() === "";
    // The way Python itself quotes it: " around text that holds a '.
    const shown = text.includes("'") ? `"${text}"` : `'${text}'`;
    if (inData && !empty) {
      return {
        id: "bad-number",
        title: `A column contains text (${shown}) where numbers are needed`,
        body: ["Somewhere in the data there is text, and this step can only work with numbers."],
        todo: [
          "Add print(df.dtypes) above this line to see which columns hold text.",
          "Models work with numbers only. Leave that column out, or turn it into numbers first (for example with pd.get_dummies).",
        ],
      };
    }
    if (target === "int" && /^\s*[+-]?\d*\.\d+\s*$/.test(text)) {
      return {
        id: "bad-number",
        title: `int() cannot read a number with a decimal point: ${shown}`,
        body: ["int() only reads whole numbers, such as '12'. A point in the text makes it fail."],
        todo: ["Use float() for decimals, or int(float(text)) to drop the part after the point."],
      };
    }
    const todo = [
      "input() and file reading give text. Add print(repr(value)) above this line: it shows the text inside quotes, so stray spaces and line ends become visible. value.strip() removes them.",
    ];
    if (/^\s*[+-]?\d+,\d+\s*$/.test(text)) {
      todo.unshift(
        "Python writes decimals with a point: 1.5, not 1,5. Replace the comma first: text.replace(',', '.').",
      );
    }
    return {
      id: "bad-number",
      title: empty
        ? `${target}() was given empty text`
        : `${target}() was given text that is not a number: ${shown}`,
      body: [
        empty
          ? "Converting an empty string fails: nothing was typed, or a line in the file is blank."
          : `${target}() only accepts digits${target === "float" ? ", a decimal point" : ""} and a sign. Words, units, commas and stray spaces make it fail.`,
      ],
      todo,
    };
  },
});

// 16. Text mixed with numbers, wrong argument count ---------------------------

interface BadTypes {
  detail: string;
}

const badTypes = define<BadTypes>({
  id: "bad-types",
  matches(type, message) {
    if (type !== "TypeError" || /NoneType/.test(message)) return null;
    if (/can only concatenate str \(not "(int|float)"\) to str/.test(message)) {
      return { detail: "concat" };
    }
    const op = /unsupported operand type\(s\) for ([^:]+): '(\w+)' and '(\w+)'/.exec(message);
    if (
      op &&
      [op[2], op[3]].includes("str") &&
      [op[2], op[3]].some((t) => t === "int" || t === "float")
    ) {
      return { detail: "operand" };
    }
    if (
      /'[<>]=?' not supported between instances of '(?:str' and '(?:int|float)|(?:int|float)' and 'str)'/.test(
        message,
      )
    ) {
      return { detail: "compare" };
    }
    if (/must be str, not (int|float)/.test(message)) return { detail: "concat" };
    return null;
  },
  describe(): Explanation {
    return {
      id: "bad-types",
      title: "Text and a number were combined as if they were the same kind of thing",
      body: [
        "Python does not silently turn '5' into 5 or 5 into '5'. input() always gives text, and so does reading a file.",
      ],
      todo: [
        "Convert the text first, int(x) or float(x), or turn the number into text with str(n) or an f-string when you are building a message.",
      ],
    };
  },
});

type BadArity =
  | { kind: "many"; fn: string; expected: string; given: number }
  | { kind: "few"; fn: string; missing: string[] }
  | { kind: "keyword"; fn: string; name: string; suggestion: string | null }
  | { kind: "builtin"; fn: string; limit: string; expected: string; given: number };

/** `'a' and 'b'` or `'a', 'b', and 'c'` as a list of bare names. */
function names(text: string): string[] {
  return [...text.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? "");
}

function listed(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1] ?? ""}`;
}

const WORD_NUMBERS: Readonly<Record<string, string>> = { no: "0", one: "1", two: "2" };

const badArity = define<BadArity>({
  id: "bad-arity",
  matches(type, message) {
    if (type !== "TypeError") return null;
    const many =
      /^(\S+)\(\) takes (\d+|no|from \d+ to \d+) positional arguments? but (\d+) (?:was|were) given/.exec(
        message,
      );
    if (many?.[1] && many[2] && many[3]) {
      return { kind: "many", fn: many[1], expected: many[2], given: Number(many[3]) };
    }
    const few = /^(\S+)\(\) missing (\d+) required positional arguments?: (.+)$/.exec(message);
    if (few?.[1] && few[3]) return { kind: "few", fn: few[1], missing: names(few[3]) };
    const keyword =
      /^(\S+)\(\) got an unexpected keyword argument '(\w+)'(?:\. Did you mean '(\w+)'\?)?/.exec(
        message,
      );
    if (keyword?.[1] && keyword[2]) {
      return { kind: "keyword", fn: keyword[1], name: keyword[2], suggestion: keyword[3] ?? null };
    }
    // Built-in functions word it their own way: `len() takes exactly one
    // argument (0 given)`, `input expected at most 1 argument, got 2`.
    const takes =
      /^(\w+)\(\) takes (exactly|at most|at least) (\w+) arguments? \((\d+) given\)/.exec(message);
    if (takes?.[1] && takes[2] && takes[3] && takes[4]) {
      return {
        kind: "builtin",
        fn: takes[1],
        limit: takes[2],
        expected: WORD_NUMBERS[takes[3]] ?? takes[3],
        given: Number(takes[4]),
      };
    }
    const expects =
      /^(\w+) expected (?:(at most|at least|exactly) )?(\d+) arguments?, got (\d+)/.exec(message);
    if (expects?.[1] && expects[3] && expects[4]) {
      return {
        kind: "builtin",
        fn: expects[1],
        limit: expects[2] ?? "exactly",
        expected: expects[3],
        given: Number(expects[4]),
      };
    }
    return null;
  },
  describe(details) {
    const { fn } = details;
    const short = fn.split(".").pop() ?? fn;
    const method = fn.includes(".");
    if (details.kind === "few") {
      const { missing } = details;
      const what = `${missing.length === 1 ? "a value" : "values"} for ${listed(missing)}`;
      if (method && missing.length === 1 && missing[0] === "self") {
        const owner = fn.slice(0, fn.lastIndexOf("."));
        return {
          id: "bad-arity",
          title: `${fn}() was called on the class ${owner} itself, not on an object made from it`,
          body: [`${short} works on one particular ${owner}, so one has to be created first.`],
          todo: [
            `Create the object, then call ${short} on it: thing = ${owner}(), then thing.${short}().`,
          ],
        };
      }
      const init = short === "__init__";
      const title = init && method ? `${fn.slice(0, fn.lastIndexOf("."))}(...)` : `${fn}()`;
      return {
        id: "bad-arity",
        title: `${title} needs ${what}`,
        body: [
          `The def line for ${short} lists ${listed(missing)}, and the call did not pass ${missing.length === 1 ? "it" : "them"}.${init ? " __init__ runs when an object is created, so its values go in the brackets after the class name." : ""}`,
        ],
        todo: [
          `Add the missing ${missing.length === 1 ? "value" : "values"} inside the brackets of the call, in the same order as on the def line.`,
        ],
      };
    }
    if (details.kind === "keyword") {
      const { name, suggestion } = details;
      return {
        id: "bad-arity",
        title: `${fn}() has no ${name} on its def line`,
        body: [
          `The call says ${name}=…, but the def line for ${short} lists no name ${name}. A name before an = inside a call must be spelled exactly as on the def line.`,
        ],
        todo: [
          suggestion
            ? `Python suggests ${suggestion}: probably a typo.`
            : "Compare the names in the call with the names on the def line.",
        ],
      };
    }
    if (details.kind === "builtin") {
      const { limit, expected, given } = details;
      const todo = [`Check what is inside the brackets after ${fn} on this line.`];
      if (fn === "input" && given > 1) {
        todo.unshift(
          "input() shows one piece of text as its question. To build the question from several parts, join them first with + or an f-string: input(f'Score for {name}: ').",
        );
      }
      return {
        id: "bad-arity",
        title: `${fn}() needs ${limit} ${count(expected, "value")} in its brackets but was given ${given === 0 ? "none" : given}`,
        body: [
          `The values a function works on go inside the brackets after its name, separated by commas. ${fn}() was given ${given === 0 ? "none" : given}.`,
        ],
        todo,
      };
    }
    const { expected, given } = details;
    const accepts = expected === "0" || expected === "no" ? "none" : expected.replace("from ", "");
    const off = given - Number(expected);
    if (method) {
      return {
        id: "bad-arity",
        title: `${fn}() was given ${off === 1 ? "one value more" : "more values"} than its def line accepts`,
        body: [
          `Python hands the object itself to a method as its first value, so thing.${short}(...) passes one value more than is written in the brackets: ${given} in all. The def line accepts ${accepts}. Usually self is missing from the def line: def ${short}(self, ...).`,
        ],
        todo: [
          "Add self as the first name on the def line. If it is already there, the call passes one value too many.",
        ],
      };
    }
    const todo = ["Make the call and the def line agree."];
    if (off === 1) {
      // Python 3.9 does not put the class name in front of a method's name.
      todo.push(
        `If ${short} is written inside a class, its def line needs self first: def ${short}(self, …).`,
      );
    }
    return {
      id: "bad-arity",
      title: `${fn}() was given ${count(given, "value")} but its def line accepts ${accepts}`,
      body: [
        `The call passes ${count(given, "value")}; the line def ${short}(...) lists ${accepts === "none" ? "no names" : count(accepts, "name")} in its brackets.`,
      ],
      todo,
    };
  },
});

export { badArity, badNumber, badTypes };
