// @vitest-environment jsdom
import { EditorState } from "@codemirror/state";
import { EditorView, runScopeHandlers, showTooltip } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";

import { DISMISSED_CLASS, NO_SIGNATURES_CLASS, signatureDismiss } from "./signatureDismiss";

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
});

/** An editor with a stand-in for the library's signature popup. */
function editor(withPopup = true): EditorView {
  const popup = showTooltip.of({
    pos: 6,
    above: true,
    create: () => {
      const dom = document.createElement("div");
      dom.className = "cm-lsp-signature-tooltip";
      return { dom };
    },
  });
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: "print(",
      selection: { anchor: 6 },
      extensions: [signatureDismiss(), withPopup ? popup : []],
    }),
  });
  return view;
}

function press(v: EditorView, init: KeyboardEventInit): boolean {
  return runScopeHandlers(v, new KeyboardEvent("keydown", init), "editor");
}

const hidden = (v: EditorView) => v.dom.classList.contains(DISMISSED_CLASS);

describe("Escape and the signature popup", () => {
  it("Escape hides a visible popup", () => {
    const v = editor();
    expect(press(v, { key: "Escape" })).toBe(true);
    expect(hidden(v)).toBe(true);
  });

  it("Escape is left alone when no popup is showing", () => {
    const v = editor(false);
    expect(press(v, { key: "Escape" })).toBe(false);
    expect(hidden(v)).toBe(false);
  });

  it("leaves Escape alone when signatures are turned off in settings", () => {
    document.body.classList.add(NO_SIGNATURES_CLASS);
    try {
      const v = editor();
      expect(press(v, { key: "Escape" })).toBe(false);
    } finally {
      document.body.classList.remove(NO_SIGNATURES_CLASS);
    }
  });

  it("stays hidden while typing arguments, comes back on a new (", () => {
    const v = editor();
    press(v, { key: "Escape" });
    v.dispatch({ changes: { from: 6, insert: "x, " }, userEvent: "input.type" });
    expect(hidden(v)).toBe(true);
    v.dispatch({ changes: { from: 9, insert: "len(" }, userEvent: "input.type" });
    expect(hidden(v)).toBe(false);
  });

  it("Mod-Shift-Space shows it again and still reaches the library", () => {
    const v = editor();
    press(v, { key: "Escape" });
    // Mod is Cmd on macOS and Ctrl elsewhere; jsdom reports a non-Mac platform.
    expect(press(v, { key: " ", code: "Space", ctrlKey: true, shiftKey: true })).toBe(false);
    expect(hidden(v)).toBe(false);
  });
});
