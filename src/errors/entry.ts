/** Helpers shared by the library files. */
import type { LibraryEntry } from "./types";

/** Erase the details type so entries with different details sit in one list. */
export function define<D>(entry: LibraryEntry<D>): LibraryEntry {
  return entry;
}

/** Capture group `i` of a match, or `?` when it did not take part. */
export function g(m: RegExpExecArray, i: number): string {
  return m[i] ?? "?";
}

const KINDS: Readonly<Record<string, string>> = {
  str: "text (str)",
  int: "a whole number (int)",
  float: "a decimal number (float)",
  bool: "a True or False value (bool)",
  list: "a list",
  tuple: "a tuple",
  dict: "a dictionary",
  set: "a set",
  range: "a range",
  function: "a function",
  builtin_function_or_method: "a built-in function",
  method: "a function that belongs to an object",
  module: "a module",
  "numpy.ndarray": "a numpy array",
  DataFrame: "a DataFrame (a table)",
  Series: "a Series (one column of a table)",
  Tensor: "a tensor",
};

/**
 * A Python type name in words a first-timer knows, with its article:
 * `str` is "text (str)", `int` is "a whole number (int)", `Dog` is "a Dog".
 */
export function kindOf(type: string): string {
  const known = KINDS[type];
  if (known !== undefined) return known;
  return `${/^[aeiou]/i.test(type) ? "an" : "a"} ${type}`;
}

/** `kindOf` at the start of a sentence. */
export function KindOf(type: string): string {
  const kind = kindOf(type);
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** "1 value", "2 values". */
export function count(n: number | string, noun: string): string {
  return `${n} ${noun}${String(n) === "1" ? "" : "s"}`;
}
