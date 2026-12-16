import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS, normalizeSettings } from "../app/settings";
import {
  cursorLineLength,
  isOverLineLength,
  lineCharCount,
  lineLengthChoice,
  lineLengthLabel,
  lineLengthSummary,
  parseLineLengthReference,
} from "./lineLength";
import { decodeText } from "./textFormat";

describe("lineCharCount", () => {
  it("counts a blank line as zero", () => {
    expect(lineCharCount("")).toBe(0);
  });

  it("includes indentation and trailing spaces", () => {
    expect(lineCharCount("    x = 1")).toBe(9);
    expect(lineCharCount("x = 1   ")).toBe(8);
    expect(lineCharCount("    ")).toBe(4);
  });

  it("counts a tab as one character", () => {
    expect(lineCharCount("\tx = 1")).toBe(6);
    expect(lineCharCount("\t\t")).toBe(2);
  });

  it("counts code points, so an emoji is one", () => {
    expect("🐸".length).toBe(2);
    expect(lineCharCount("🐸")).toBe(1);
    expect(lineCharCount('name = "🐸🐍"')).toBe(11);
    expect(lineCharCount("𝑥 = 1")).toBe(5);
  });

  it("counts a lone surrogate as one rather than losing it", () => {
    expect(lineCharCount("a\ud83dz")).toBe(3);
  });

  it("leaves out a line ending handed in with the text", () => {
    expect(lineCharCount("x = 1\r\n")).toBe(5);
    expect(lineCharCount("x = 1\n")).toBe(5);
    expect(lineCharCount("x = 1\r")).toBe(5);
  });
});

describe("cursorLineLength", () => {
  const at = (doc: string, pos: number) =>
    cursorLineLength(EditorState.create({ doc, selection: { anchor: pos } }));

  it("counts the whole line wherever the cursor is on it", () => {
    const doc = "first\n    second line  \nthird";
    expect(at(doc, 6)).toBe(17);
    expect(at(doc, 14)).toBe(17);
    expect(at(doc, 23)).toBe(17);
    expect(at(doc, 0)).toBe(5);
  });

  it("does not count the line ending of a CRLF document", () => {
    // What CodeMirror itself makes of CRLF text...
    expect(at("ab\r\ncde\r\n", 0)).toBe(2);
    expect(at("ab\r\ncde\r\n", 4)).toBe(3);
    // ...and what a CRLF file becomes when SPAWN opens it.
    const { text, format } = decodeText(new TextEncoder().encode("ab\r\ncde\r\n"));
    expect(format.eol).toBe("\r\n");
    expect(at(text, 0)).toBe(2);
    expect(at(text, 3)).toBe(3);
    expect(at(text, text.length)).toBe(0);
  });
});

describe("isOverLineLength", () => {
  it("is never over with the reference off, however long the line", () => {
    expect(isOverLineLength(120, null)).toBe(false);
    expect(isOverLineLength(100_000, null)).toBe(false);
    expect(normalizeSettings({}).editor.lineLengthReference).toBeNull();
    expect(isOverLineLength(120, DEFAULT_SETTINGS.editor.lineLengthReference)).toBe(false);
  });

  it.each([79, 89, 99, 120, 1])("is over only above %i", (reference) => {
    expect(isOverLineLength(reference - 1, reference)).toBe(false);
    expect(isOverLineLength(reference, reference)).toBe(false);
    expect(isOverLineLength(reference + 1, reference)).toBe(true);
  });

  it("stops being over as soon as the reference is switched off", () => {
    const on = normalizeSettings({ editor: { lineLengthReference: 79 } });
    expect(isOverLineLength(83, on.editor.lineLengthReference)).toBe(true);
    const off = normalizeSettings({ editor: { lineLengthReference: null } });
    expect(isOverLineLength(83, off.editor.lineLengthReference)).toBe(false);
  });
});

describe("what the status bar says", () => {
  it("shows a plain count", () => {
    expect(lineLengthLabel(83)).toBe("83 chars");
    expect(lineLengthLabel(1)).toBe("1 char");
    expect(lineLengthLabel(0)).toBe("0 chars");
  });

  it("mentions the reference only when one is set", () => {
    expect(lineLengthSummary(83, null)).toBe("83 characters on this line.");
    expect(lineLengthSummary(83, 79)).toBe("83 characters on this line. Reference: 79.");
    expect(lineLengthSummary(1, 79)).toBe("1 character on this line. Reference: 79.");
  });
});

describe("the setting", () => {
  it("maps a stored reference to the choice shown", () => {
    expect(lineLengthChoice(null)).toBe("off");
    expect(lineLengthChoice(79)).toBe("79");
    expect(lineLengthChoice(89)).toBe("89");
    expect(lineLengthChoice(99)).toBe("99");
    expect(lineLengthChoice(100)).toBe("custom");
  });

  it("accepts only positive whole numbers as a custom reference", () => {
    expect(parseLineLengthReference("120")).toBe(120);
    expect(parseLineLengthReference(" 72 ")).toBe(72);
    expect(parseLineLengthReference("0")).toBeNull();
    expect(parseLineLengthReference("-5")).toBeNull();
    expect(parseLineLengthReference("7.5")).toBeNull();
    expect(parseLineLengthReference("")).toBeNull();
    expect(parseLineLengthReference("abc")).toBeNull();
    expect(parseLineLengthReference("100000")).toBeNull();
  });

  it("falls back to off for a stored value that is not a positive integer", () => {
    expect(
      normalizeSettings({ editor: { lineLengthReference: 0 } }).editor.lineLengthReference,
    ).toBe(null);
    expect(
      normalizeSettings({ editor: { lineLengthReference: "wide", tabSize: 2 } }).editor,
    ).toMatchObject({ lineLengthReference: null, tabSize: 2 });
    expect(
      normalizeSettings({ editor: { lineLengthReference: 120 } }).editor.lineLengthReference,
    ).toBe(120);
  });
});
