/**
 * Check Before Submitting: state and the entry points the command and the
 * panel use. `runCheck(file)` saves, wires the real ports (interpreter,
 * working directory, filesystem, processes) and runs the sequence; items
 * land in `checkItems()` as they finish. `cancelCheck()` kills whatever is
 * running. Output is captured privately: the Output panel and Metrics
 * never see a check's run.
 */
import { createSignal } from "solid-js";

import { describeWorkingDirectory, projectSettings, resolveWorkingDirectory } from "../app/project";
import { settings } from "../app/settings";
import { brood } from "../app/state";
import { dirtyPaths, saveAllDirty } from "../editor/documents";
import { interpreterInfo, selectedCandidate, selectedInterpreter } from "../env/store";
import { dirName, joinPath, listDir, pathExists, readText } from "../ipc";
import { summarize, type CheckContext, type CheckItem } from "./model";
import { runToCompletion } from "./process";
import { runChecks, type CheckPorts } from "./sequence";

export type CheckStatus = "idle" | "running";

const [checkItems, setCheckItems] = createSignal<readonly CheckItem[]>([]);
const [checkStatus, setCheckStatus] = createSignal<CheckStatus>("idle");
const [checkedFile, setCheckedFile] = createSignal<string | null>(null);
/**
 * True when the check ran while files had unsaved changes that were not
 * saved first, so what was checked is the last saved version.
 */
const [checkedSavedOnly, setCheckedSavedOnly] = createSignal(false);

/**
 * What the current results were produced with: the interpreter, the folder
 * and whether unsaved changes were left out. Null until a check has started.
 */
const [checkedContext, setCheckedContext] = createSignal<CheckContext | null>(null);

export { checkItems, checkStatus, checkedContext, checkedFile, checkedSavedOnly };

export const checkSummary = () => summarize(checkItems(), checkStatus() === "running");

let controller: AbortController | null = null;

/** Replace the item with the same id, or append. */
function emit(item: CheckItem): void {
  setCheckItems((current) => {
    const index = current.findIndex((i) => i.id === item.id);
    if (index === -1) return [...current, item];
    const next = [...current];
    next[index] = item;
    return next;
  });
}

export async function runCheck(file: string): Promise<void> {
  if (checkStatus() === "running") return;
  // Running from here on, before the first await, so a second F6 while the
  // files save cannot start a second check that Cancel could not reach.
  setCheckStatus("running");
  controller = new AbortController();
  const { signal } = controller;
  setCheckItems([]);
  setCheckedFile(file);
  setCheckedContext(null);

  try {
    // Same rule as Run (F5): save first only when the setting says so. With
    // it off the files on disk are what runs, so say that this is what was
    // checked instead of quietly testing an older version.
    if (settings().spawn.saveBeforeSpawn) {
      setCheckedSavedOnly(false);
      await saveAllDirty();
    } else {
      setCheckedSavedOnly(dirtyPaths().size > 0);
    }
    const ports = checkPorts(file, signal);
    // Recorded from the same ports the checks use, so the panel cannot
    // describe a different Python or folder than the one that ran.
    setCheckedContext({
      file,
      python: ports.python,
      pythonVersion: ports.pythonVersion,
      cwdLabel: ports.cwdLabel,
      testsLabel:
        ports.root && ports.root !== ports.cwd
          ? describeWorkingDirectory(ports.root, ports.root)
          : null,
      savedOnly: checkedSavedOnly(),
    });
    await runChecks(ports);
  } finally {
    if (signal.aborted) {
      setCheckItems((items) => items.filter((i) => i.state !== "running"));
    }
    controller = null;
    setCheckStatus("idle");
  }
}

function checkPorts(file: string, signal: AbortSignal): CheckPorts {
  const root = brood();
  const cwd = resolveWorkingDirectory(file);
  const fileDir = dirName(file);
  const otherDir = root && root !== cwd ? root : fileDir !== cwd ? fileDir : null;
  const project = projectSettings();

  return {
    file,
    root,
    python: selectedInterpreter(),
    pythonVersion: interpreterInfo()?.version ?? selectedCandidate()?.version ?? null,
    cwd,
    cwdLabel: describeWorkingDirectory(cwd, root),
    otherDir,
    otherLabel: otherDir ? describeWorkingDirectory(otherDir, root) : null,
    projectJsonVersion: project.pythonVersion ?? null,
    testCommand: project.testCommand ?? null,
    timeoutMs: settings().check.timeoutSeconds * 1000,
    readText,
    exists: pathExists,
    listDir,
    join: joinPath,
    run: (request, timeoutMs) => runToCompletion(request, { timeoutMs, signal }),
    emit: (item) => {
      if (!signal.aborted || item.state !== "running") emit(item);
    },
    signal,
  };
}

export function cancelCheck(): void {
  controller?.abort();
}
