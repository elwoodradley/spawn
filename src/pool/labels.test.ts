import { describe, expect, it } from "vitest";

import {
  clearQuestion,
  consoleLabel,
  freshLabel,
  nameList,
  restartQuestion,
  withEditedNote,
} from "./labels";

describe("result labels", () => {
  it("says a Run, a Debug and a Check start from a fresh Python", () => {
    expect(freshLabel("Run", "train.py")).toBe("Run · fresh Python · train.py");
    expect(freshLabel("Debug", "train.py")).toBe("Debug · fresh Python · train.py");
    expect(freshLabel("Check", "train.py")).toBe("Check · fresh Python · train.py");
  });

  it("says a cell ran where variables are remembered", () => {
    expect(consoleLabel({ scope: "cell", fileName: "train.py", startLine: 12, endLine: 20 })).toBe(
      "Cell · lines 12 to 20 · the console remembers variables",
    );
    expect(consoleLabel({ scope: "cell", fileName: "train.py", startLine: 3, endLine: 3 })).toBe(
      "Cell · line 3 · the console remembers variables",
    );
  });

  it("labels a selection, one line and the whole file", () => {
    expect(
      consoleLabel({ scope: "selection", fileName: "train.py", startLine: 14, endLine: 14 }),
    ).toBe("Selection · line 14 · the console remembers variables");
    expect(
      consoleLabel({ scope: "selection", fileName: "train.py", startLine: 14, endLine: 16 }),
    ).toBe("Selection · lines 14 to 16 · the console remembers variables");
    expect(consoleLabel({ scope: "file", fileName: "train.py", startLine: 1, endLine: 40 })).toBe(
      "File in the console · train.py · the console remembers variables",
    );
  });

  it("adds the edited note once and takes it away again", () => {
    const label = "Cell · line 3 · the console remembers variables";
    const edited = withEditedNote(label, true);
    expect(edited).toBe(`${label} · edited since this ran`);
    expect(withEditedNote(edited, true)).toBe(edited);
    expect(withEditedNote(edited, false)).toBe(label);
    expect(withEditedNote(label, false)).toBe(label);
  });
});

describe("questions before something is lost", () => {
  it("lists four names and counts the rest", () => {
    expect(nameList(["df"])).toBe("df");
    expect(nameList(["df", "model"])).toBe("df and model");
    expect(nameList(["df", "model", "X", "y"])).toBe("df, model, X and y");
    expect(nameList(["df", "model", "X", "y", "a", "b", "c"])).toBe("df, model, X, y and 3 more");
  });

  it("asks before a restart with the count and the names", () => {
    expect(restartQuestion(["df", "model", "X", "y", "a", "b", "c"])).toBe(
      "Restart the console? These 7 variables will be cleared: df, model, X, y and 3 more. Files on disk are not changed.",
    );
    expect(restartQuestion(["df"])).toBe(
      "Restart the console? This variable will be cleared: df. Files on disk are not changed.",
    );
  });

  it("says what Clear variables does not reset", () => {
    expect(clearQuestion(7)).toBe(
      "Clear 7 variables? Imported libraries stay loaded, and settings changed inside them (random seeds, plot styles) are not reset. Restart for a completely fresh start.",
    );
    expect(clearQuestion(1)).toMatch(/^Clear 1 variable\? /);
  });
});
