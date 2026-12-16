/**
 * The summary "Inspect state" puts above the variable list: which Python
 * the Interactive Console is, when it started, what has run in it, and
 * which cells of the open file have been edited since they ran or ran
 * before a cell above them.
 */
import { createEffect, createMemo, For, on } from "solid-js";

import { activeFilePath } from "../app/state";
import { parseCells } from "../editor/cells";
import { activeView } from "../editor/view";
import { baseName } from "../ipc";
import Icon from "../ui/Icon";
import { runSummary } from "./cellState";
import { poolStatus } from "./client";
import { execLog, statesFor } from "./execTracker";
import { consoleInfo, hideConsoleSummary, refreshConsoleInfo, summaryLines } from "./inspectState";

export default function ConsoleSummary() {
  const runs = createMemo(() => runSummary(execLog()));

  // The console's own answer changes when it starts, stops or runs something.
  createEffect(
    on([poolStatus, () => runs().runs], () => void refreshConsoleInfo(), { defer: true }),
  );

  const lines = createMemo(() => {
    // The log changes with every run and with every edit to a file that ran.
    execLog();
    const file = activeFilePath();
    const doc = activeView()?.state.doc;
    const cells = file && doc ? parseCells(doc) : [];
    const states = file && doc ? statesFor(file, doc, cells) : [];
    return summaryLines({
      info: consoleInfo(),
      runs: runs(),
      fileName: file && doc ? baseName(file) : null,
      cells: cells.map((cell, i) => ({
        line: cell.fromLine,
        status: states[i] ?? { state: "notRun", at: null, seq: null },
      })),
    });
  });

  return (
    <div class="sp-vars__summary" role="region" aria-label="Interactive Console state">
      <button class="sp-vars__btn sp-vars__summary-close" title="Hide" onClick={hideConsoleSummary}>
        <Icon name="close" size={12} />
      </button>
      <For each={lines()}>{(line) => <p>{line}</p>}</For>
    </div>
  );
}
