/**
 * Escape hides the signature popup ("(*values: object, sep: …") that the
 * language server shows while typing a call. @codemirror/lsp-client has no
 * way to close it from outside (its state field is private), so the popup is
 * hidden with a class on the editor instead, and the library keeps tracking
 * the call underneath.
 *
 * It stays hidden for the rest of that call and comes back when a new "(" is
 * typed, or on demand with Mod-Shift-Space (the library's own binding).
 */
import { Prec, StateEffect, StateField, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";

export const DISMISSED_CLASS = "sp-signature-dismissed";
/**
 * Set on an ancestor of the editor when the "Show function signatures"
 * setting is off; Editor.css hides the popup under it for good.
 */
export const NO_SIGNATURES_CLASS = "sp-no-signatures";
const TOOLTIP_SELECTOR = ".cm-lsp-signature-tooltip";

const setDismissed = StateEffect.define<boolean>();

const dismissed = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setDismissed)) return effect.value;
    if (value && tr.docChanged && tr.isUserEvent("input")) {
      let opened = false;
      tr.changes.iterChanges((_fa, _ta, _fb, _tb, inserted) => {
        if (inserted.toString().includes("(")) opened = true;
      });
      if (opened) return false;
    }
    return value;
  },
  provide: (field) =>
    EditorView.editorAttributes.from(field, (on): Record<string, string> =>
      on ? { class: DISMISSED_CLASS } : {},
    ),
});

function signatureVisible(view: EditorView): boolean {
  return (
    !view.state.field(dismissed) &&
    view.dom.closest(`.${NO_SIGNATURES_CLASS}`) === null &&
    view.dom.querySelector(TOOLTIP_SELECTOR) !== null
  );
}

export function signatureDismiss(): Extension {
  return [
    dismissed,
    // Above the library's Prec.high keymap so Mod-Shift-Space can un-hide
    // first; returns false there so the library still runs its command.
    // The completion list (Prec.highest) still takes Escape before this.
    Prec.high(
      keymap.of([
        {
          key: "Escape",
          run: (view) => {
            if (!signatureVisible(view)) return false;
            view.dispatch({ effects: setDismissed.of(true) });
            return true;
          },
        },
        {
          key: "Mod-Shift-Space",
          run: (view) => {
            if (view.state.field(dismissed)) view.dispatch({ effects: setDismissed.of(false) });
            return false;
          },
        },
      ]),
    ),
    EditorView.baseTheme({
      // The signature element is the .cm-tooltip box itself.
      [`&.${DISMISSED_CLASS} ${TOOLTIP_SELECTOR}`]: { display: "none" },
    }),
  ];
}
