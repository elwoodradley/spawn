/**
 * Smart Enter for completions.
 *
 * The completion list often offers the very word already typed (`name` after
 * typing `name`). A plain Enter would "accept" that no-op and swallow the
 * newline, which reads as broken indentation. Here Enter accepts only when
 * the selected completion finishes a word that is still being typed (see
 * `enterAccepts`); otherwise the list closes and Enter inserts an indented
 * newline as usual. Tab accepts whenever the
 * list is open, matching what students know from other editors.
 */
import {
  acceptCompletion,
  closeCompletion,
  completionStatus,
  currentCompletions,
  selectedCompletion,
  type Completion,
} from "@codemirror/autocomplete";
import { insertNewlineAndIndent } from "@codemirror/commands";
import { Prec, type EditorState } from "@codemirror/state";
import { keymap, type Command } from "@codemirror/view";

import { PYTHON_KEYWORDS } from "./keywords";

/** The identifier fragment immediately before `pos`. */
export function typedPrefix(state: EditorState, pos: number): string {
  const line = state.doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from);
  const m = /[A-Za-z_][\w]*$/.exec(before);
  return m ? m[0] : "";
}

/** Would applying this completion change the document? */
export function completionChangesText(typed: string, completion: Completion): boolean {
  const insert = typeof completion.apply === "string" ? completion.apply : completion.label;
  // A function `apply` (server text edits) may do anything; assume it matters
  // unless the label is exactly what is already there.
  if (typeof completion.apply === "function") return completion.label !== typed;
  return insert !== typed;
}

/**
 * Should Enter accept `selected`, given the word already typed and every
 * label on offer?
 *
 * Not when the word is finished. `break` + Enter must make a new line, not
 * `breakpoint`; `name` + Enter must not become `NameError`. A word is
 * finished when it is a Python keyword, when it is itself one of the offers,
 * or when the selected offer is only a loose match (it does not begin with
 * exactly what was typed). Tab still accepts in every one of these cases.
 */
export function enterAccepts(
  typed: string,
  selected: Completion,
  labels: readonly string[],
): boolean {
  if (!completionChangesText(typed, selected)) return false;
  if (typed === "") return true;
  if (PYTHON_KEYWORDS.has(typed) || labels.includes(typed)) return false;
  return selected.label.startsWith(typed);
}

const smartEnter: Command = (view) => {
  if (completionStatus(view.state) !== "active") return false;
  const selected = selectedCompletion(view.state);
  const typed = typedPrefix(view.state, view.state.selection.main.head);
  const labels = currentCompletions(view.state).map((c) => c.label);
  if (selected && enterAccepts(typed, selected, labels)) return acceptCompletion(view);
  closeCompletion(view);
  return insertNewlineAndIndent(view);
};

const tabAccept: Command = (view) => {
  if (completionStatus(view.state) !== "active" || !selectedCompletion(view.state)) return false;
  return acceptCompletion(view);
};

/** Add before the default keymaps so these win over the library's Enter. */
export function completionKeys() {
  return Prec.highest(
    keymap.of([
      { key: "Enter", run: smartEnter },
      { key: "Tab", run: tabAccept },
    ]),
  );
}
