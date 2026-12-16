/**
 * Pool commands: spawn a cell, a selection, everything above, or the whole
 * file into the persistent kernel; interrupt or restart it; show the
 * variables pane. The app shell calls `registerPoolCommands()` once.
 *
 * The commands that restart the console, clear its variables or describe
 * its state are in stateCommands.ts.
 */
import { createEffect, createRoot, on } from "solid-js";

import { registerCommands } from "../app/commands";
import {
  outputVisible,
  setOutputVisible,
  setSidebarTab,
  setSidebarVisible,
  sidebarTab,
  sidebarVisible,
} from "../app/layout";
import { activeFilePath } from "../app/state";
import { cellAt, parseCells } from "../editor/cells";
import { setCellMenu, setCellRunner } from "../editor/cellDecorations";
import { isViewerPath } from "../viewer/docx";
import { activeView } from "../editor/view";
import { showContextMenu } from "../ui/ContextMenu";
import { cmd } from "../ui/menus";
import { output } from "../spawn/controller";
import { pool, poolStatus } from "./client";
import { connectTracker } from "./execTracker";
import { consoleLostItsVariables, pieceForCellAt, runPiece } from "./runPiece";
import { restartAndRun, runCellsThrough, stateCommands } from "./stateCommands";

async function spawnCell(advance: boolean): Promise<void> {
  const view = activeView();
  if (!view) return;
  const found = pieceForCellAt(view, view.state.selection.main.head);
  if (!found) return;
  if (advance && found.next !== null) {
    view.dispatch({ selection: { anchor: found.next }, scrollIntoView: true });
  }
  await runPiece(found.piece);
}

async function spawnSelection(): Promise<void> {
  const view = activeView();
  if (!view) return;
  const { from, to, head } = view.state.selection.main;
  const doc = view.state.doc;
  if (from === to) {
    const line = doc.lineAt(head);
    await runPiece({
      code: line.text,
      startLine: line.number,
      endLine: line.number,
      scope: "selection",
      from: line.from,
      to: line.to,
      wholeLines: true,
    });
    return;
  }
  const startLine = doc.lineAt(from).number;
  const endLine = doc.lineAt(to).number;
  await runPiece({
    code: doc.sliceString(from, to),
    startLine,
    endLine,
    scope: "selection",
    from,
    to,
  });
}

/**
 * Every cell down to the one the cursor is in, one after another in the
 * console as it is, stopping at the first that fails. Each cell is its own
 * run, so each has its own label in the Output tab and its own state.
 */
async function spawnAbove(): Promise<void> {
  const view = activeView();
  if (!view) return;
  const here = cellAt(parseCells(view.state.doc), view.state.selection.main.head);
  if (here) await runCellsThrough(view, here.index);
}

async function spawnWholeFile(): Promise<void> {
  const view = activeView();
  if (!view) return;
  const doc = view.state.doc;
  await runPiece({
    code: doc.toString(),
    startLine: 1,
    endLine: doc.lines,
    scope: "file",
    from: 0,
    to: doc.length,
  });
}

function toggleVariables(): void {
  if (!sidebarVisible()) {
    setSidebarVisible(true);
    setSidebarTab("pool");
    return;
  }
  setSidebarTab(sidebarTab() === "pool" ? "brood" : "pool");
}

// Not a handout tab: the editor under it still holds the last code file.
const hasEditor = () => {
  const path = activeFilePath();
  return activeView() !== null && path !== null && !isViewerPath(path);
};
const poolWarm = () => poolStatus() !== "cold";

export function registerPoolCommands(): () => void {
  setCellRunner((view, pos) => {
    const found = pieceForCellAt(view, pos);
    if (found) void runPiece(found.piece);
  });
  // The small menu on a cell's run button: the two ways to run it from a
  // console that holds nothing from before.
  setCellMenu((view, pos, x, y) => {
    const cell = cellAt(parseCells(view.state.doc), pos);
    if (!cell) return;
    showContextMenu(x, y, [
      cmd("pool.restartRunAll"),
      {
        kind: "action",
        label: "Restart and Run Through This Cell",
        run: () => restartAndRun(cell.index),
      },
    ]);
  });
  connectTracker({
    activeFile: activeFilePath,
    markBlock: (block, edited) => output.setBlockEdited(block, edited),
  });
  // A console that stopped or restarted holds nothing any cell made.
  const disposeWatch = createRoot((disposeRoot) => {
    createEffect(
      on(
        poolStatus,
        (status) => {
          if (status === "cold" || status === "croaked") consoleLostItsVariables();
        },
        { defer: true },
      ),
    );
    return disposeRoot;
  });
  const dispose = registerCommands([
    {
      id: "pool.spawnCell",
      title: "Run Cell",
      keys: "Shift-Enter",
      enabled: hasEditor,
      run: () => spawnCell(true),
    },
    {
      id: "pool.spawnCellStay",
      title: "Run Cell (stay)",
      keys: "Mod-Shift-Enter",
      enabled: hasEditor,
      run: () => spawnCell(false),
    },
    {
      id: "pool.spawnSelection",
      title: "Run Selection",
      keys: "Alt-Enter",
      enabled: hasEditor,
      run: spawnSelection,
    },
    {
      id: "pool.spawnAbove",
      title: "Run All Cells Above",
      enabled: hasEditor,
      run: spawnAbove,
    },
    {
      id: "pool.spawnFile",
      title: "Run File in Interactive Console",
      keys: "Mod-Shift-F5",
      enabled: hasEditor,
      run: spawnWholeFile,
    },
    {
      id: "pool.interrupt",
      title: "Interrupt Interactive Console",
      keys: "Mod-Shift-.",
      enabled: poolWarm,
      run: async () => {
        await pool().interrupt();
        output.system("console interrupted");
      },
    },
    ...stateCommands(hasEditor),
    {
      id: "pool.toggleVariables",
      title: "Toggle Variables",
      keys: "Mod-Shift-V",
      run: toggleVariables,
    },
    {
      id: "pool.showOutput",
      title: "Show the output panel",
      hidden: true,
      run: () => {
        if (!outputVisible()) setOutputVisible(true);
      },
    },
  ]);
  return () => {
    setCellRunner(null);
    setCellMenu(null);
    connectTracker(null);
    disposeWatch();
    dispose();
  };
}
