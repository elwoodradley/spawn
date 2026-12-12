/**
 * Lists that did not hold what the code expected: too few or too many values
 * to share out among names, nothing left to take, an item that is not there.
 * Pure, like `library.ts`. A position past the end is in `library.ts`.
 */
import { count, define } from "./entry";

// 24. Unpacking ---------------------------------------------------------------

interface Unpacking {
  names: number;
  /** How many values arrived; null when Python only says "too many". */
  values: number | null;
}

const unpacking = define<Unpacking>({
  id: "unpacking",
  matches(type, message) {
    if (type !== "ValueError") return null;
    const few = /^not enough values to unpack \(expected (\d+), got (\d+)\)/.exec(message);
    if (few?.[1] && few[2]) return { names: Number(few[1]), values: Number(few[2]) };
    // Python 3.14 adds the count: (expected 2, got 3).
    const many = /^too many values to unpack \(expected (\d+)(?:, got (\d+))?\)/.exec(message);
    if (many?.[1]) return { names: Number(many[1]), values: many[2] ? Number(many[2]) : null };
    return null;
  },
  describe: ({ names, values }) => ({
    id: "unpacking",
    title: `The left side has ${count(names, "name")} but the right side gave ${values === null ? `more than ${count(names, "value")}` : count(values, "value")}`,
    body: [
      "a, b = … needs exactly as many values as there are names. This often happens with text.split() when the text has fewer or more parts than expected.",
    ],
    todo: [
      "Print the value on the right-hand side to see how many items it really has.",
      "In a loop, for a, b in items: needs every item to have exactly that many parts. To go through a dictionary's keys and values together, use for key, value in d.items():.",
    ],
  }),
});

// 25. Nothing left to take ----------------------------------------------------

type Empty = "pop" | "choice" | "max" | "min" | "dictionary" | "set";

const emptySequence = define<Empty>({
  id: "empty-list",
  matches(type, message) {
    if (type === "IndexError") {
      if (/^pop from empty list/.test(message)) return "pop";
      if (/^Cannot choose from an empty sequence/.test(message)) return "choice";
    }
    if (type === "ValueError") {
      // "max() arg is an empty sequence"; 3.12+: "max() iterable argument is empty".
      const m = /^(max|min)\(\) (?:arg is an empty sequence|iterable argument is empty)/.exec(
        message,
      );
      if (m?.[1] === "max" || m?.[1] === "min") return m[1];
    }
    if (type === "KeyError") {
      if (/popitem\(\): dictionary is empty/.test(message)) return "dictionary";
      if (/pop from an empty set/.test(message)) return "set";
    }
    return null;
  },
  describe(kind) {
    const what = kind === "dictionary" || kind === "set" ? kind : "list";
    const body = {
      pop: "pop() takes the last item out of a list and hands it over. There was no item left to take.",
      choice: "random.choice() picks one item from a list. There was no item to pick.",
      max: "max() finds the largest item in a list. With no items there is no largest one.",
      min: "min() finds the smallest item in a list. With no items there is no smallest one.",
      dictionary: "popitem() takes an entry out of a dictionary. There was no entry left to take.",
      set: "pop() takes an item out of a set. There was no item left to take.",
    }[kind];
    return {
      id: "empty-list",
      title: `The ${what} was empty`,
      body: [body],
      todo: [
        "Check that items were added before this line: print(len(items)).",
        kind === "pop" || kind === "dictionary" || kind === "set"
          ? `In a loop that takes items out, stop when none are left: while items: runs only while the ${what} still has something in it.`
          : "If the list may be empty, check first: if items: runs only when there is at least one item.",
      ],
    };
  },
});

// 26. An item that is not there -----------------------------------------------

const notInList = define<"list" | "text">({
  id: "not-in-list",
  matches(type, message) {
    if (type !== "ValueError") return null;
    if (/^substring not found/.test(message)) return "text";
    // list.remove(x); list.index(x) before 3.14 ("2 is not in list") and from it.
    if (
      /^(?:list|tuple)\.(?:remove|index)\(x\): x not in (?:list|tuple)|is not in (?:list|tuple)$/.test(
        message,
      )
    ) {
      return "list";
    }
    return null;
  },
  describe: (kind) =>
    kind === "text"
      ? {
          id: "not-in-list",
          title: "The text you searched for is not there",
          body: [
            "index() needs the piece of text to be there. Text is compared exactly: 'Sam' and 'sam' are different, and so are 'a' and 'a ' with a space.",
          ],
          todo: [
            "Check with if part in text: first, or use text.find(part), which gives -1 instead of an error when it is not there.",
          ],
        }
      : {
          id: "not-in-list",
          title: "The item you asked for is not in the list",
          body: [
            "remove() and index() need the item to be there. Values are compared exactly: 2 and '2' are different, and so are 'Sam' and 'sam'.",
          ],
          todo: ["Check with if x in items: first."],
        },
});

export { emptySequence, notInList, unpacking };
