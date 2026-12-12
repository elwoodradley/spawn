/**
 * Data-handling errors from pandas, numpy and scikit-learn that are not
 * about shapes: a whole column used as one yes-or-no, empty cells given to a
 * model, and a file saved in another encoding. Pure, like `library.ts`.
 */
import { define } from "./entry";

// 27. A whole column where one True or False is needed -------------------------

const ambiguousTruth = define<"table" | "array">({
  id: "ambiguous-truth",
  matches(type, message) {
    if (!/Error$/.test(type)) return null;
    if (/The truth value of a (?:Series|DataFrame|Index) is ambiguous/.test(message))
      return "table";
    if (
      /The truth value of an array with more than one element is ambiguous/.test(message) ||
      /Boolean value of Tensor with more than one value is ambiguous/.test(message)
    ) {
      return "array";
    }
    return null;
  },
  describe: (kind) => ({
    id: "ambiguous-truth",
    title: `if needs one yes-or-no answer, but this comparison gives one per ${kind === "table" ? "row" : "item"}`,
    body: [
      kind === "table"
        ? "Comparing a whole column checks every row and gives a True or False for each one. if, while, and, or and not need a single True or False."
        : "Comparing a whole array checks every item and gives a True or False for each one. if, while, and, or and not need a single True or False.",
    ],
    todo:
      kind === "table"
        ? [
            "To pick rows use df[df['age'] > 12].",
            "Combine conditions with & and | (each in brackets), not and / or.",
            "To ask whether any or all rows match, add .any() or .all().",
          ]
        : [
            "To pick items use a[a > 1].",
            "Combine conditions with & and | (each in brackets), not and / or.",
            "To ask whether any or all items match, add .any() or .all(): if (a > 1).any():",
          ],
  }),
});

// 28. Empty cells given to a model ---------------------------------------------

const hasNan = define<true>({
  id: "has-nan",
  matches: (type, message) =>
    type === "ValueError" && /^Input (?:X |y )?contains NaN/.test(message) ? true : null,
  describe: () => ({
    id: "has-nan",
    title: "The data has empty cells, and this model cannot use them",
    body: [
      "NaN is how pandas and numpy mark a missing value: a cell that was empty in the file, or a calculation that had no result.",
    ],
    todo: [
      "Find them with df.isna().sum(), then drop those rows with df.dropna() or fill them with df.fillna(…).",
    ],
  }),
});

// 29. A file in another encoding -----------------------------------------------

interface Encoding {
  codec: string;
  /** Starts with the two bytes Windows puts in front of UTF-16 text. */
  utf16: boolean;
}

const textEncoding = define<Encoding>({
  id: "text-encoding",
  matches(type, message) {
    if (type !== "UnicodeDecodeError") return null;
    const m = /^'([\w-]+)' codec can't decode bytes? (0x[0-9a-f]{2})?.*? in position (\d+)/.exec(
      message,
    );
    if (!m?.[1]) return null;
    return {
      codec: m[1],
      utf16: m[3] === "0" && (m[2] === "0xff" || m[2] === "0xfe"),
    };
  },
  describe({ codec, utf16 }) {
    const utf8 = codec === "utf-8" || codec === "utf8";
    const why =
      "Every text file is saved with an encoding, a rule for storing letters as numbers. Python read this file with one rule and met something that does not fit it, usually an accented letter or a symbol saved by another program.";
    if (!utf8) {
      return {
        id: "text-encoding",
        title: "The file is saved in a different encoding than the one Python tried",
        body: [why],
        facts: [{ label: "Python tried", value: codec }],
        todo: [
          "Most text files today are UTF-8. Say so when opening the file: open(name, encoding='utf-8') or pd.read_csv(name, encoding='utf-8').",
        ],
      };
    }
    return {
      id: "text-encoding",
      title: "The file is not saved as UTF-8 text, so Python could not read some characters",
      body: [why],
      todo: [
        utf16
          ? "This file looks like it was saved as UTF-16 (Notepad calls it Unicode): try open(name, encoding='utf-16') or pd.read_csv(name, encoding='utf-16')."
          : "Files exported from Excel are often cp1252: try open(name, encoding='cp1252') or pd.read_csv(name, encoding='cp1252').",
        "If the file is not text at all (an image, an .xlsx), it needs a different function.",
      ],
    };
  },
});

export { ambiguousTruth, hasNan, textEncoding };
