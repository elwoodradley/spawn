/**
 * Syntax and indentation errors, input at end-of-file, and wrong attribute
 * names. Pure, like `library.ts`.
 */
import { define, kindOf, KindOf } from "./entry";
import { userFrame } from "./frames";
import { describeShadowed } from "./libraryImports";
import { isRealModule } from "./packages";

// 12. Syntax and indentation -------------------------------------------------

interface Syntax {
  type: string;
  message: string;
  line: number | null;
}

interface SyntaxRule {
  re: RegExp;
  title: string;
  body: (m: RegExpExecArray) => string;
  todo?: string;
}

const SYNTAX_RULES: SyntaxRule[] = [
  {
    re: /unterminated (?:triple-quoted )?(?:f-)?string literal|EO[LF] while scanning (?:triple-quoted )?string literal/,
    title: "A string is missing its closing quote",
    body: () => "Python reached the end of the line (or file) while still inside a string.",
    todo: "Add the matching quote, and check that a quote inside the text is escaped or uses the other quote character.",
  },
  {
    re: /'(.)' was never closed|unexpected EOF while parsing/,
    title: "A bracket was opened and never closed",
    body: (m) =>
      m[1]
        ? `The ${m[1]} on the line Python points at has no matching closing bracket, so everything after it was read as part of the same expression.`
        : "Python ran out of file while still waiting for a closing bracket.",
    todo: "Count the ( [ { on that line; the missing one is often on the line before the one reported.",
  },
  {
    re: /unmatched '(.)'/,
    title: "There is a closing bracket with no opening one",
    body: (m) =>
      `The ${m[1] ?? "bracket"} on this line closes something that was never opened. Often it is one bracket too many at the end of the line.`,
    todo: "Count the opening and closing brackets on this line; every ( [ { needs exactly one ) ] }.",
  },
  {
    re: /closing parenthesis '(.)' does not match opening parenthesis '(.)'/,
    title: "The brackets do not pair up",
    body: (m) =>
      `A ${m[2] ?? "bracket"} was closed with ${m[1] ?? "a different bracket"}. Each kind of bracket closes only its own kind: ( with ), [ with ], { with }.`,
  },
  {
    re: /Perhaps you forgot a comma/,
    title: "A comma is probably missing between two items",
    body: () =>
      'Two values sit next to each other with nothing between them, usually inside a list, tuple or call. If this is meant to be text, it needs quotes: print("hello world").',
  },
  {
    re: /expected ':'/,
    title: "A colon is missing at the end of the line",
    body: () =>
      "Lines that start a block (if, elif, else, for, while, def, class, try, with) must end with a colon. If the line says else if, Python spells that elif.",
  },
  {
    re: /expected '\('/,
    title: "def needs brackets after the function's name",
    body: () =>
      "The name of a function is always followed by round brackets, even when nothing goes in them: def f():",
  },
  {
    re: /expected an indented block(?: after (.+?) on line (\d+))?/,
    title: "The line after a colon must be indented",
    body: (m) =>
      `The line above ends with a colon, so the lines that belong to it must start four spaces further right.${m[1] ? ` Python expected them after the ${m[1]} on line ${m[2] ?? "?"}.` : ""}`,
    todo: "Indent the lines that belong to it by four spaces, or write pass if there is nothing to do yet.",
  },
  {
    re: /unexpected indent/,
    title: "This line is indented more than the one before it",
    body: () =>
      "Indentation is how Python knows where a block starts and ends, so an extra indent where no block was opened is an error.",
    todo: "Line it up with the line above, or open a block (if, for, def ...) that it belongs to.",
  },
  {
    re: /unindent does not match any outer indentation level/,
    title: "This line's indentation matches none of the levels above it",
    body: () =>
      "When a block ends, the next line must go back to exactly one of the earlier indentation levels.",
    todo: "Make every level a multiple of four spaces; select the block and press Tab / Shift+Tab to fix it.",
  },
  {
    re: /inconsistent use of tabs and spaces/,
    title: "This file mixes tabs and spaces for indentation",
    body: () => "Python 3 refuses indentation that mixes the two, even when it looks aligned.",
    todo: "Use spaces everywhere; the editor's Tab key inserts four spaces.",
  },
  {
    re: /Missing parentheses in call to 'print'/,
    title: "print needs parentheses in Python 3",
    body: () => "print x was Python 2. In Python 3, print is a function: print(x).",
  },
  {
    re: /Maybe you meant '==' or ':=' instead of '='|cannot assign to comparison/,
    title: "A single = was used where a comparison == was probably meant",
    body: () =>
      "= puts a value into a name; == asks whether two things are equal. An if or while line needs ==.",
  },
  {
    re: /cannot assign to /,
    title: "The left side of a single = must be a name",
    body: () =>
      "= puts the value on its right into the name on its left, so name = 5 works and 5 = name does not. Inside { } a dictionary uses a colon: {'a': 1}.",
    todo: "If the line is meant to ask whether two things are equal, use == instead of =.",
  },
  {
    re: /'return' outside function/,
    title: "return is used outside a function",
    body: () => "return only works inside a def. Here Python found it outside any function.",
    todo: "Check the indentation: the return line must start further right than the def line it belongs to.",
  },
  {
    re: /'(break|continue)' (?:outside|not properly in) loop/,
    title: "break or continue is used outside a loop",
    body: (m) =>
      `${m[1] ?? "break"} only works inside a for or while loop. Here Python found it outside any loop.`,
    todo: "Check the indentation: the line must start further right than the for or while line it belongs to.",
  },
  {
    re: /invalid syntax\. Did you mean '(\w+)'\?/,
    title: "A keyword is misspelled or has a capital letter",
    body: (m) =>
      `Python suggests writing ${m[1] ?? "another word"} instead. Its own words (if, else, while, for, def ...) are written in small letters and must be spelled exactly.`,
  },
  {
    re: /invalid character '(.)' \(U\+([0-9A-F]+)\)|invalid non-printable character/,
    title: "A character pasted from a document is not one Python understands",
    body: (m) =>
      m[1]
        ? `The character ${m[1]} looks like a quote or dash but is a typographic one, the kind word processors and slides insert.`
        : "An invisible character is hiding in this line, usually pasted from a document.",
    todo: "Delete it and type the plain ' \" or - from the keyboard.",
  },
  {
    re: /invalid decimal literal/,
    title: "A number runs straight into a name",
    body: () =>
      "Something like 2x or 3rd_place: a name cannot start with a digit, and multiplication needs a *.",
  },
];

const syntax = define<Syntax>({
  id: "syntax",
  matches(type, message, frames) {
    if (type !== "SyntaxError" && type !== "IndentationError" && type !== "TabError") return null;
    return { type, message, line: frames[frames.length - 1]?.line ?? null };
  },
  describe({ type, message, line }) {
    const at = line === null ? "" : ` (line ${line})`;
    const rule = SYNTAX_RULES.find((r) => r.re.test(message));
    const m = rule ? rule.re.exec(message) : null;
    if (rule && m) {
      return {
        id: "syntax",
        title: `${rule.title}${at}`,
        body: [rule.body(m)],
        todo: rule.todo ? [rule.todo] : [],
      };
    }
    const indentation = type !== "SyntaxError";
    return {
      id: "syntax",
      title: indentation
        ? `The indentation on this line is wrong${at}`
        : `Python could not read this line${at}`,
      body: [
        indentation
          ? "Blocks must be indented consistently, four spaces per level."
          : "Python stopped before running anything, because it could not make sense of how this line is written. The ^ under the code shows where it gave up; the mistake is at that spot or just before it, sometimes on the line above.",
      ],
      todo: indentation
        ? []
        : [
            "Check this line and the one above for a missing closing bracket or quote, a missing colon at the end of an if / for / while / def line, or a missing comma.",
          ],
    };
  },
});

// 13. input() at end of file --------------------------------------------------

const eof = define<true>({
  id: "eof",
  matches: (type, message) =>
    type === "EOFError" && /EOF when reading a line|EOF/.test(message) ? true : null,
  describe: () => ({
    id: "eof",
    title: "The program asked a question and got no answer",
    body: [
      "input() shows its question in the Output panel with a box next to it, and waits for you to type there and press Enter. This time the input was closed first (Ctrl+D does that), or the program asked more questions than it was given answers.",
    ],
    todo: ["Run again, click the box next to the question, type your answer, and press Enter."],
  }),
});

// 14. Wrong attribute name ----------------------------------------------------

interface BadAttribute {
  owner: string;
  attribute: string;
  suggestion: string | null;
  module: boolean;
  /** `A.x` asked of the class itself, not of an object made from it. */
  ofClass: boolean;
  /** The user's file, so the probe can look for a file hiding the module. */
  script: string | null;
}

const NUMBERS = new Set(["int", "float", "bool"]);
const SIZED = new Set(["list", "str", "tuple", "dict", "set"]);
const TEXT_METHODS = new Set([
  "upper",
  "lower",
  "strip",
  "split",
  "title",
  "capitalize",
  "startswith",
  "endswith",
  "contains",
]);

/** The methods people reach for from other languages, and what Python has instead. */
function usualMixUp(owner: string, attribute: string): string | null {
  const adds = ["append", "add", "push", "insert_end"].includes(attribute);
  if (SIZED.has(owner) && ["length", "size", "len"].includes(attribute)) {
    return "Python counts items with a function, not with a dot: use len(items).";
  }
  if (owner === "list" && adds) return "Lists use append: items.append(x).";
  if (owner === "list" && attribute === "shape") {
    return "Only arrays have .shape; use len(x), or turn the list into an array with np.array(x).";
  }
  if (owner === "str" && adds) return "Text is joined with +: text = text + more.";
  if (owner === "tuple" && (adds || attribute === "remove")) {
    return "A tuple cannot be changed; use a list, written with [ ], instead.";
  }
  if (owner === "dict" && adds) return "A dictionary gets a new entry with d[key] = value.";
  if (NUMBERS.has(owner) && (adds || attribute === "sort")) {
    return "The value is a single number here, not a list. If the name held a list earlier, check that it was not overwritten with a number.";
  }
  if (owner === "numpy.ndarray" && attribute === "append") {
    return "An array has a fixed size. Use np.append(a, x), or build a list with append and turn it into an array at the end.";
  }
  if (owner === "DataFrame" && attribute === "append") {
    return "append was removed from pandas; use pd.concat([df, other]).";
  }
  if (owner === "Series" && TEXT_METHODS.has(attribute)) {
    return `For a whole column, text methods go through .str: df['name'].str.${attribute}().`;
  }
  if (owner === "DataFrame") {
    return `If ${attribute} is meant to be a column, the table has no column with exactly that name. Add print(df.columns) above this line to see the names it has.`;
  }
  return null;
}

const badAttribute = define<BadAttribute>({
  id: "bad-attribute",
  matches(type, message, frames) {
    if (type !== "AttributeError" || /NoneType/.test(message)) return null;
    const m =
      /^(?:(module) '([^']+)'|'([^']+)' object|type object '([^']+)') has no attribute '([^']+)'(?:\. Did you mean: '([^']+)'\?)?/.exec(
        message,
      );
    if (!m?.[5]) return null;
    const owner = m[2] ?? m[3] ?? m[4] ?? "object";
    return {
      owner,
      attribute: m[5],
      suggestion: m[6] ?? null,
      module: m[1] === "module",
      ofClass: m[4] !== undefined,
      script: userFrame(frames)?.file ?? null,
    };
  },
  describe({ owner, attribute, suggestion, module, ofClass }) {
    if (module) {
      return {
        id: "bad-attribute",
        title: `The module ${owner} has nothing called ${attribute}`,
        body: [
          `The code asked ${owner} for ${attribute}, and no function or constant with that name exists in it.`,
        ],
        todo: [
          suggestion
            ? `Python suggests .${suggestion}: probably a typo.`
            : `Check the spelling in the library's documentation. If it is right, the installed version of ${owner} may be older than the one the example was written for.`,
        ],
      };
    }
    const hint = usualMixUp(owner, attribute);
    const todo = suggestion ? [`Python suggests .${suggestion}: probably a typo.`] : [];
    if (hint) todo.push(hint);
    if (todo.length === 0) {
      todo.push(
        "Check the spelling after the dot. Add print(type(x)) above this line to see what kind of value x really is.",
      );
    }
    return {
      id: "bad-attribute",
      title: ofClass
        ? `The class ${owner} has no .${attribute}`
        : `${KindOf(owner)} has no .${attribute}`,
      body: [
        ofClass
          ? `The name before the dot is the class ${owner} itself, and it has nothing called ${attribute}.`
          : `The value before the dot is ${kindOf(owner)}, and that kind of value has nothing called ${attribute}.`,
      ],
      todo,
    };
  },
  async probe({ owner, attribute, module, script }, context, fs) {
    // Before Python 3.13 nothing in the message says that `random` is the
    // student's own random.py. Only a name that is also a real module can be
    // hidden this way; a missing name in helper.py is just a missing name.
    if (!module || owner.includes(".") || !isRealModule(owner)) return null;
    const beside = script ? fs.dirName(script) : null;
    for (const dir of new Set([context.cwd, context.projectRoot, beside])) {
      if (!dir) continue;
      const path = fs.join(dir, `${owner}.py`);
      if (await fs.exists(path))
        return describeShadowed({ module: owner, wanted: attribute, path });
    }
    return null;
  },
});

export { badAttribute, eof, syntax };
