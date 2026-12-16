/**
 * Edit-menu commands. They forward to CodeMirror on the live editor. Keys
 * are mostly left to CodeMirror's own keymap, which runs first when the
 * editor has focus; the menu shows those chords as hints.
 */
import { redo, selectAll, undo } from "@codemirror/commands";
import { gotoLine, openSearchPanel } from "@codemirror/search";

import { selectLine, selectPythonBlock } from "../editor/lineNumbers";
import { runEditorCommand } from "../editor/view";
import { DOCX_FIND_EVENT, focusedDocument } from "../viewer/DocxView";
import { isViewerPath } from "../viewer/docx";
import { registerCommands, type Command } from "./commands";
import { activeFilePath } from "./state";

// A handout tab (.docx) shows the viewer, but the editor underneath still
// holds the last code file: Undo there would change a file nobody is looking
// at, and the next Run would save it.
const hasCode = () => {
  const path = activeFilePath();
  return path !== null && !isViewerPath(path);
};

// The same goes for a pinned handout: while the keyboard is in it, Undo,
// Redo and Select all are about the handout (which cannot be edited), never
// about the code beside it.
const hasEditor = () => hasCode() && focusedDocument() === null;

/**
 * The document Find should search, or null for the code editor: the document
 * the keyboard is in, else the document tab that is showing.
 */
function findTarget(): string | null {
  const focused = focusedDocument();
  if (focused !== null) return focused;
  const active = activeFilePath();
  return active !== null && isViewerPath(active) ? active : null;
}

/** Chords CodeMirror binds itself; shown in menus, not registered globally. */
export const EDITOR_HINTS = {
  undo: "Mod-Z",
  redo: "Mod-Shift-Z",
  selectAll: "Mod-A",
  gotoLine: "Alt-G",
} as const;

const editCommands: Command[] = [
  { id: "edit.undo", title: "Undo", enabled: hasEditor, run: () => void runEditorCommand(undo) },
  { id: "edit.redo", title: "Redo", enabled: hasEditor, run: () => void runEditorCommand(redo) },
  {
    id: "edit.find",
    title: "Find",
    keys: "Mod-F",
    enabled: () => hasCode() || findTarget() !== null,
    run: () => {
      // Find follows the keyboard: a document (in a tab or pinned) has its
      // own find box, the editor has CodeMirror's panel.
      const path = findTarget();
      if (path !== null) {
        window.dispatchEvent(new CustomEvent(DOCX_FIND_EVENT, { detail: { path } }));
        return;
      }
      void runEditorCommand(openSearchPanel);
    },
  },
  {
    id: "edit.replace",
    title: "Find and replace",
    keys: "Mod-H",
    enabled: hasEditor,
    run: () => void runEditorCommand(openSearchPanel),
  },
  {
    id: "edit.selectAll",
    title: "Select all",
    enabled: hasEditor,
    run: () => void runEditorCommand(selectAll),
  },
  {
    id: "edit.selectLine",
    title: "Select line",
    keys: "Mod-L",
    enabled: hasEditor,
    run: () => void runEditorCommand(selectLine),
  },
  {
    id: "edit.selectBlock",
    title: "Select Python block",
    keys: "Mod-Shift-B",
    enabled: hasEditor,
    run: () => void runEditorCommand(selectPythonBlock),
  },
  {
    id: "edit.gotoLine",
    title: "Go to line",
    enabled: hasEditor,
    run: () => void runEditorCommand(gotoLine),
  },
];

export function registerEditCommands(): () => void {
  return registerCommands(editCommands);
}
