/**
 * The TypeErrors of the first month: a value of one kind used as if it were
 * another (text as a count, a number as a list, a list as a function). Pure,
 * like `library.ts`. None, and text mixed with numbers, are matched earlier.
 */
import { define, kindOf } from "./entry";
import type { Explanation } from "./types";

// 17. Text or a decimal where a whole number is needed -------------------------

const wholeNumber = define<string>({
  id: "whole-number",
  matches(type, message) {
    if (type !== "TypeError") return null;
    return /^'([\w.]+)' object cannot be interpreted as an integer$/.exec(message)?.[1] ?? null;
  },
  describe(found) {
    const base = {
      id: "whole-number",
      body: ["range() and similar functions count with whole numbers, and nothing else will do."],
    };
    if (found === "str") {
      return {
        ...base,
        title: "A whole number was needed here, but this is text",
        body: [`${base.body[0] ?? ""} input() always gives text, even when digits were typed.`],
        todo: ["Convert first: n = int(input(...))."],
      };
    }
    if (found === "float") {
      return {
        ...base,
        title: "A whole number was needed here, but this is a decimal number",
        body: [`${base.body[0] ?? ""} Even 4.0 counts as a decimal, and / always gives one.`],
        todo: ["Use // instead of / to divide without a remainder, or convert with int(x)."],
      };
    }
    return {
      ...base,
      title: `A whole number was needed here, but this is ${kindOf(found)}`,
      todo: [`If you meant how many items it has, use len(x).`],
    };
  },
});

// 18. Brackets after something that is not a function --------------------------

const notCallable = define<string>({
  id: "not-callable",
  matches(type, message) {
    if (type !== "TypeError") return null;
    return /^'([\w.]+)' object is not callable/.exec(message)?.[1] ?? null;
  },
  describe(found): Explanation {
    const title = "Brackets ( ) were put after something that is not a function";
    if (found === "module") {
      return {
        id: "not-callable",
        title,
        body: [
          "The name before the ( is a whole module, a toolbox of functions, not one function. After import random, random is the toolbox; the function is inside it.",
        ],
        todo: ["Name the function inside the module, after a dot: random.randint(1, 6)."],
      };
    }
    return {
      id: "not-callable",
      title,
      body: [
        `The value before the ( is ${kindOf(found)}, and only functions can be followed by ( ).`,
        "Three usual causes: a variable was given the name of a function (list, str, input, print, sum, max), so the function is hidden; round brackets were used where square ones were meant, items[0] not items(0); or a * is missing, 2 * (3 + 4).",
      ],
      todo: [
        "Look at the name just before the ( on this line. If it is also a built-in function's name, rename your variable.",
      ],
    };
  },
});

// 19. Something other than a whole number inside [ ] ---------------------------

interface BadSubscript {
  what: string;
  found: string | null;
}

const badSubscript = define<BadSubscript>({
  id: "bad-subscript",
  matches(type, message) {
    if (type !== "TypeError") return null;
    const m =
      /^(list|tuple|string) indices must be integers(?: or slices)?(?:, not '?([\w.]+)'?)?/.exec(
        message,
      );
    return m?.[1] ? { what: m[1], found: m[2] ?? null } : null;
  },
  describe({ what, found }) {
    const text = what === "string";
    const title = `A position in ${text ? "a piece of text" : `a ${what}`} must be a whole number`;
    if (text) {
      return {
        id: "bad-subscript",
        title,
        body: [
          "The value before the [ ] is text, so only a position number can go inside the brackets: name[0] is the first letter.",
        ],
        todo: [
          "If you expected a dictionary here, add print(type(x)) above this line. Looping over a dictionary with for item in d: gives its keys, which are text; use d[item] to get the value.",
        ],
      };
    }
    const cause =
      found === "str"
        ? "The value in the [ ] is text. If it came from input(), convert it with int(). If you are looping with for item in items, item is already the value, not its position."
        : found === "float"
          ? "The value in the [ ] is a decimal number. / always gives a decimal, even 4 / 2; use // for a whole number."
          : found === "tuple"
            ? "There is a comma inside the [ ]. For a list inside a list, use two pairs of brackets: items[0][1] rather than items[0, 1]."
            : `The value in the [ ] is ${found ? kindOf(found) : "not a whole number"}.`;
    return {
      id: "bad-subscript",
      title,
      body: [cause],
      todo: ["Print the value that goes inside the [ ] just above this line to see what it is."],
    };
  },
});

// 20. One number, or a function, used like a list ------------------------------

interface NotAList {
  found: string;
  tried: "index" | "loop" | "length" | "unpack";
}

const NUMBERS = new Set(["int", "float", "bool"]);
const FUNCTIONS = new Set(["function", "builtin_function_or_method", "method"]);

const notAList = define<NotAList>({
  id: "not-a-list",
  matches(type, message) {
    if (type !== "TypeError") return null;
    const shapes: [RegExp, NotAList["tried"]][] = [
      [/^'([\w.]+)' object is not subscriptable/, "index"],
      [/^'([\w.]+)' object is not iterable/, "loop"],
      [/^object of type '([\w.]+)' has no len\(\)/, "length"],
      [/^cannot unpack non-iterable ([\w.]+) object/, "unpack"],
    ];
    for (const [re, tried] of shapes) {
      const found = re.exec(message)?.[1];
      if (found && (NUMBERS.has(found) || FUNCTIONS.has(found))) return { found, tried };
    }
    return null;
  },
  describe({ found, tried }) {
    if (FUNCTIONS.has(found)) {
      if (tried === "index") {
        return {
          id: "not-a-list",
          title: "Square brackets [ ] were put after a function",
          body: [
            "A function is called with round brackets. Square brackets pick an item out of a list or a dictionary.",
          ],
          todo: ["Use round brackets: input('name'), not input['name']."],
        };
      }
      return {
        id: "not-a-list",
        title: "A function was used without its brackets ( )",
        body: [
          "Without ( ) a function's name stands for the function itself, not for what it gives back, so there is nothing to go through or count.",
        ],
        todo: ["Add the brackets: for key in d.keys(): rather than for key in d.keys:."],
      };
    }
    const did = {
      index: "pick an item out of it with [ ]",
      loop: "go through it item by item",
      length: "take its length",
      unpack: "split it into several names",
    }[tried];
    return {
      id: "not-a-list",
      title: "This value is a single number, not a list",
      body: [`The value is ${kindOf(found)}, and the code tried to ${did}.`],
      todo: [
        ...(tried === "loop"
          ? ["To repeat something 5 times, write for i in range(5): rather than for i in 5:."]
          : []),
        "If the name was a list earlier, check that it was not overwritten with a number.",
      ],
    };
  },
});

// 21. A list plus something that is not a list ---------------------------------

const listConcat = define<string>({
  id: "list-concat",
  matches(type, message) {
    if (type !== "TypeError") return null;
    return /^can only concatenate list \(not "([\w.]+)"\) to list/.exec(message)?.[1] ?? null;
  },
  describe: (found) => ({
    id: "list-concat",
    title: "Only a list can be added to a list with +",
    body: [
      `The + here has a list on one side and ${kindOf(found)} on the other. list + list joins two lists; it does not add a single item.`,
    ],
    todo: ["To add one item use items.append(x) or items + [x]."],
  }),
});

// 22. A list as a dictionary key or set member ---------------------------------

const unhashable = define<string>({
  id: "unhashable",
  matches(type, message) {
    if (type !== "TypeError") return null;
    return /unhashable type: '([\w.]+)'/.exec(message)?.[1] ?? null;
  },
  describe: (found) => ({
    id: "unhashable",
    title: `${found === "list" ? "A list" : found === "dict" ? "A dictionary" : found === "set" ? "A set" : `This kind of value (${found})`} cannot be a dictionary key or a set member`,
    body: [
      "Keys and set members must be values that can never change: text, numbers and tuples. Lists, dictionaries and sets can change, so Python refuses them.",
    ],
    todo: ["Use a tuple instead of a list: (1, 2) rather than [1, 2]."],
  }),
});

// 23. Changing text or a tuple in place ----------------------------------------

const immutable = define<"str" | "tuple">({
  id: "immutable",
  matches(type, message) {
    if (type !== "TypeError") return null;
    const m =
      /^'(str|tuple)' object (?:does not|doesn't) support item (?:assignment|deletion)/.exec(
        message,
      );
    return m?.[1] === "str" || m?.[1] === "tuple" ? m[1] : null;
  },
  describe: (found) =>
    found === "str"
      ? {
          id: "immutable",
          title: "Text cannot be changed in place",
          body: [
            "text[0] can be read, but nothing can be put into it. To change text, build a new string and give it the same name.",
          ],
          todo: ["Build a new string: text = 'J' + text[1:], or text = text.replace('a', 'b')."],
        }
      : {
          id: "immutable",
          title: "A tuple cannot be changed after it is made",
          body: [
            "Values in round brackets, (1, 2), form a tuple. Its items can be read but not replaced.",
          ],
          todo: ["Use a list, written with square brackets [1, 2], when the items need to change."],
        },
});

export { badSubscript, immutable, listConcat, notAList, notCallable, unhashable, wholeNumber };
