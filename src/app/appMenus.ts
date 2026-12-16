/**
 * The menu bar's contents. Built from commands plus live data (recent
 * items, themes), so it is a function the bar calls when it renders.
 */
import { cmd, separator, type Menu, type MenuEntry } from "../ui/menus";
import { EDITOR_HINTS } from "./editCommands";
import { forgetRecent, recentBroods, recentFiles } from "./recent";
import { settings } from "./settings";
import { openFile, openRecentBrood } from "./state";

function recentEntries(): MenuEntry[] {
  const broods: MenuEntry[] = recentBroods().map((path) => ({
    kind: "action",
    label: path,
    run: () => openRecentBrood(path),
  }));
  const files: MenuEntry[] = recentFiles().map((path) => ({
    kind: "action",
    label: path,
    run: () => openFile(path),
  }));
  if (broods.length === 0 && files.length === 0) return [];
  return [
    ...broods,
    ...(broods.length && files.length ? [separator] : []),
    ...files,
    separator,
    {
      kind: "action",
      label: "Clear recent",
      run: () => {
        for (const p of [...recentBroods(), ...recentFiles()]) forgetRecent(p);
      },
    },
  ];
}

/**
 * The Theme submenu. It opens the theme picker (every theme, with a preview
 * as you move through them) and does not list the themes itself: twenty-odd
 * entries ran off the bottom of the window, and a menu cannot scroll without
 * cutting off the level that opens beside it.
 */
function themeEntries(): MenuEntry[] {
  return [cmd("theme.pick"), separator, cmd("theme.reload"), cmd("theme.openFolder")];
}

export function appMenus(): Menu[] {
  return [
    {
      label: "File",
      items: [
        cmd("file.new"),
        cmd("file.open", { label: "Open file…" }),
        cmd("brood.open", { label: "Open project…" }),
        cmd("project.close"),
        { kind: "submenu", label: "Open recent", items: recentEntries() },
        cmd("brood.quickOpen", { label: "Go to file…" }),
        separator,
        cmd("file.save"),
        cmd("file.saveAs"),
        cmd("file.saveAll"),
        separator,
        cmd("file.print", { label: "Print…" }),
        separator,
        cmd("settings.open", { label: "Settings…" }),
        separator,
        cmd("tab.close"),
        cmd("app.quit"),
      ],
    },
    {
      label: "Edit",
      items: [
        cmd("edit.undo", { hint: EDITOR_HINTS.undo }),
        cmd("edit.redo", { hint: EDITOR_HINTS.redo }),
        separator,
        cmd("edit.find"),
        cmd("edit.replace"),
        cmd("brood.findInFiles", { label: "Find in files…" }),
        cmd("edit.selectAll", { hint: EDITOR_HINTS.selectAll }),
        cmd("edit.selectLine"),
        cmd("edit.selectBlock"),
        separator,
        cmd("edit.gotoLine", { label: "Go to line…", hint: EDITOR_HINTS.gotoLine }),
        separator,
        cmd("lsp.definition"),
        cmd("lsp.references"),
        cmd("lsp.rename", { hint: "F2" }),
        cmd("lsp.restart"),
      ],
    },
    {
      label: "Run",
      items: [
        cmd("spawn.run"),
        cmd("spawn.stop"),
        separator,
        cmd("check.run"),
        cmd("check.cancel"),
        separator,
        cmd("output.clear"),
        cmd("output.focusStdin"),
        separator,
        cmd("output.find"),
        cmd("output.copy"),
        cmd("output.save"),
        cmd("output.toggleWrap"),
        cmd("output.toggleTimestamps"),
      ],
    },
    {
      label: "Console",
      items: [
        cmd("pool.spawnCell"),
        cmd("pool.spawnCellStay"),
        cmd("pool.spawnSelection"),
        cmd("pool.spawnAbove"),
        cmd("pool.spawnFile"),
        separator,
        cmd("pool.restartRunAll"),
        cmd("pool.restartRunThrough"),
        separator,
        cmd("pool.interrupt", { label: "Interrupt" }),
        cmd("pool.restart", { label: "Restart Interactive Console" }),
        cmd("pool.clearVariables"),
        separator,
        cmd("pool.toggleVariables", { label: "Variables" }),
        cmd("pool.inspectState", { label: "Inspect State" }),
      ],
    },
    {
      label: "View",
      items: [
        cmd("view.toggleSidebar"),
        cmd("view.toggleOutput"),
        cmd("view.moveOutput"),
        cmd("view.outputTaller"),
        cmd("view.outputShorter"),
        cmd("view.outputMaximize"),
        cmd("view.toggleWordWrap", {
          label: "Word wrap",
          checked: () => settings().editor.wordWrap,
        }),
        cmd("view.inlineValues", {
          label: "Inline values",
          checked: () => settings().editor.inlineValues,
        }),
        separator,
        cmd("view.zoomIn"),
        cmd("view.zoomOut"),
        cmd("view.zoomReset"),
        separator,
        cmd("palette.open"),
        separator,
        { kind: "submenu", label: "Theme", items: themeEntries() },
        cmd("settings.open", { label: "Settings…" }),
      ],
    },
    {
      label: "Help",
      items: [cmd("help.shortcuts"), cmd("help.about")],
    },
  ];
}
