/**
 * Dataset checks: after every Interactive Console exec, ask the console for a
 * plain-language health report on each DataFrame or 2-D array the exec
 * created or changed, and append it to the output after the exec's own
 * output. Rule-based, no model; the checks live in pool_health.py.
 *
 * What the tracker remembers belongs to one console and one project: when
 * the console stops or another project opens it starts again, so a "don't
 * check this variable again" does not follow the name `df` everywhere.
 */
import { createEffect, createRoot, on } from "solid-js";

import { settings } from "../app/settings";
import { brood } from "../app/state";
import { pool, poolStatus } from "../pool/client";
import { onExecFinished } from "../pool/hooks";
import type { DatasetChecked, ExecRequest } from "../pool/protocol";
import { output } from "../spawn/controller";
import { datasetTracker } from "./tracker";

async function report(
  names: readonly string[],
  exec: number,
  request: ExecRequest | undefined,
): Promise<void> {
  for (const name of names) {
    if (datasetTracker.isDismissed(name)) continue;
    try {
      const health = await pool().datasetHealth(name);
      // The card says which run it describes: the values can change later
      // without the shape changing, and only "Check again" looks anew.
      const checked: DatasetChecked = {
        at: Date.now(),
        file: request?.file ?? null,
        line: request?.startLine ?? 1,
        scope: request?.scope ?? "cell",
      };
      if (health) output.appendRich({ kind: "dataset", name, health, checked }, exec);
    } catch {
      // One plain line instead of silence, which would read as "no problems".
      output.system(`Dataset check for ${name} could not run.`);
    }
  }
}

/** Subscribe to finished execs; returns the unsubscribe function. */
export function installDatasetChecks(): () => void {
  // Reports run one after another so two quick cells keep their order.
  let queue: Promise<void> = Promise.resolve();
  const unsubscribe = onExecFinished(({ request, result, variables }) => {
    // Track even when the setting is off, so turning it on later does not
    // report every frame that already existed.
    const names = datasetTracker.plan(variables);
    if (!settings().console.datasetChecks || names.length === 0) return;
    queue = queue.then(() => report(names, result.exec, request)).catch(() => undefined);
  });
  const dispose = createRoot((disposeRoot) => {
    createEffect(
      on(
        poolStatus,
        (status) => {
          if (status === "cold" || status === "croaked") datasetTracker.reset();
        },
        { defer: true },
      ),
    );
    createEffect(on(brood, () => datasetTracker.reset(), { defer: true }));
    return disposeRoot;
  });
  return () => {
    unsubscribe();
    dispose();
  };
}
