/**
 * Commands for spawning, the output panel, and metamorphosis. The app shell
 * calls `registerSpawnCommands()` once on mount.
 */
import { createEffect, createRoot, on } from "solid-js";

import { registerCommands } from "../app/commands";
import { settings } from "../app/settings";
import { activeFilePath, brood } from "../app/state";
import {
  refreshInterpreters,
  refreshMlInfo,
  startMemoryPolling,
  toggleMetamorphosis,
} from "../env/store";
import { copyOutput, saveOutput } from "../output/outputActions";
import { showOutputTab } from "../output/OutputPanel";
import {
  openFind,
  setShowTimestamps,
  setWrapLines,
  showTimestamps,
  wrapLines,
} from "../output/view";
import { openFindInFiles } from "../ui/FindInFiles";
import { openQuickOpen } from "../ui/QuickOpen";
import {
  applyRunPatterns,
  output,
  requestStdinFocus,
  spawnFile,
  spawnStatus,
  stopSpawn,
} from "./controller";
import { runs } from "./runHistory";
import { clearRunHistory } from "./runStore";

export function registerSpawnCommands(): () => void {
  const runActive = async () => {
    const path = activeFilePath();
    if (path) await spawnFile(path);
  };

  const dispose = registerCommands([
    {
      id: "spawn.run",
      title: "Run File",
      keys: "F5",
      enabled: () => isPython(activeFilePath()) && spawnStatus() === "idle",
      run: runActive,
    },
    {
      id: "spawn.runAlt",
      title: "Run File (alternate key)",
      keys: "Mod-Enter",
      enabled: () => isPython(activeFilePath()) && spawnStatus() === "idle",
      run: runActive,
    },
    {
      id: "spawn.stop",
      title: "Stop",
      keys: "Shift-F5",
      enabled: () => spawnStatus() === "running",
      run: stopSpawn,
    },
    {
      id: "output.clear",
      title: "Results: clear the output",
      run: () => output.clear(),
    },
    {
      id: "output.clearRunHistory",
      title: "Results: clear run history for this project",
      enabled: () => runs().length > 0,
      run: async () => {
        await clearRunHistory();
      },
    },
    {
      id: "output.focusStdin",
      title: "Results: type an answer for the running program",
      keys: "Mod-I",
      run: requestStdinFocus,
    },
    {
      id: "metamorphosis.open",
      title: "Select Python Interpreter",
      run: () => toggleMetamorphosis(),
    },
    {
      id: "metamorphosis.refresh",
      title: "Refresh interpreters",
      run: () => refreshInterpreters(brood()),
    },
    {
      id: "env.probeMl",
      title: "Python: check for numpy, torch and a GPU again",
      run: refreshMlInfo,
    },
    {
      id: "output.showRun",
      title: "Results: show Metrics",
      run: () => showOutputTab("run"),
    },
    {
      id: "output.showConsole",
      title: "Results: show Output",
      run: () => showOutputTab("output"),
    },
    {
      id: "output.find",
      title: "Results: find in the output",
      run: () => {
        showOutputTab("output");
        openFind();
      },
    },
    { id: "output.copy", title: "Results: copy all the output", run: copyOutput },
    { id: "output.save", title: "Results: save the output to a file…", run: saveOutput },
    {
      id: "output.toggleWrap",
      title: "Results: wrap long lines, or stop wrapping them",
      run: () => {
        setWrapLines(!wrapLines());
      },
    },
    {
      id: "output.toggleTimestamps",
      title: "Results: show or hide the time beside each line",
      run: () => {
        setShowTimestamps(!showTimestamps());
      },
    },
    {
      id: "brood.quickOpen",
      title: "Go to file…",
      keys: "Mod-P",
      enabled: () => brood() !== null,
      run: openQuickOpen,
    },
    {
      id: "brood.findInFiles",
      title: "Find in files…",
      keys: "Mod-Shift-F",
      enabled: () => brood() !== null,
      run: openFindInFiles,
    },
  ]);

  const stopMemory = startMemoryPolling();

  // Rediscover interpreters whenever the brood changes (and once at start);
  // keep the metrics parser in step with the user's patterns.
  const disposeRoot = createRoot((disposeFn) => {
    createEffect(on(brood, (root) => void refreshInterpreters(root)));
    createEffect(on(() => settings().run.patterns, applyRunPatterns));
    return disposeFn;
  });

  return () => {
    dispose();
    disposeRoot();
    stopMemory();
  };
}

/** Only Python files spawn; a handout in a viewer tab does not. */
function isPython(path: string | null): boolean {
  return path !== null && /\.pyw?$/i.test(path);
}
