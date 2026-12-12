import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { completionChangesText, enterAccepts, typedPrefix } from "./completionKeys";

describe("typedPrefix", () => {
  it("returns the identifier fragment before the cursor", () => {
    const state = EditorState.create({ doc: "    return name" });
    expect(typedPrefix(state, state.doc.length)).toBe("name");
    expect(typedPrefix(state, 4)).toBe("");
    const dotted = EditorState.create({ doc: "np.ar" });
    expect(typedPrefix(dotted, 5)).toBe("ar");
  });
});

describe("completionChangesText", () => {
  it("is false when the completion equals what is typed", () => {
    expect(completionChangesText("name", { label: "name" })).toBe(false);
    expect(completionChangesText("name", { label: "name", apply: "name" })).toBe(false);
  });

  it("is true when accepting would insert something", () => {
    expect(completionChangesText("na", { label: "name" })).toBe(true);
    expect(completionChangesText("name", { label: "NameError" })).toBe(true);
    expect(completionChangesText("name", { label: "name", apply: "name()" })).toBe(true);
  });

  it("trusts a function apply unless the label is the typed word", () => {
    const fn = () => {};
    expect(completionChangesText("name", { label: "name", apply: fn })).toBe(false);
    expect(completionChangesText("na", { label: "name", apply: fn })).toBe(true);
  });
});

describe("enterAccepts", () => {
  const offer = (label: string) => ({ label });

  it("finishes a word that is still being typed", () => {
    expect(enterAccepts("pri", offer("print"), ["print", "property"])).toBe(true);
    expect(enterAccepts("", offer("append"), ["append"])).toBe(true);
  });

  it("leaves a finished keyword alone", () => {
    expect(enterAccepts("break", offer("breakpoint"), ["breakpoint"])).toBe(false);
    expect(enterAccepts("continue", offer("ConnectionRefusedError"), [])).toBe(false);
    expect(enterAccepts("pass", offer("PendingDeprecationWarning"), [])).toBe(false);
    expect(enterAccepts("except", offer("Exception"), ["Exception"])).toBe(false);
  });

  it("leaves a word alone when it is itself on offer", () => {
    expect(enterAccepts("total", offer("totals"), ["totals", "total"])).toBe(false);
  });

  it("does not swap a word for a loose match", () => {
    expect(enterAccepts("name", offer("NameError"), ["NameError"])).toBe(false);
  });

  it("does not accept the word already there", () => {
    expect(enterAccepts("print", offer("print"), ["print"])).toBe(false);
  });
});
