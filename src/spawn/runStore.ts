/**
 * Persist the kept runs per project in the app store, so run history (with
 * its code snapshots) survives a restart. One store key holds a map from
 * project root to that project's runs; only the last few projects are kept.
 * What is written is what is in memory: the `run.keepRuns` setting is the one
 * limit on runs per project.
 *
 * `installRunHistory()` wires it to the open project: when the project
 * changes the list is swapped, and every change to the list is written back.
 */
import { createEffect, createRoot, on, onCleanup } from "solid-js";
import { z } from "zod";

import { settings } from "../app/settings";
import { brood } from "../app/state";
import { confirm, getRunHistory, setRunHistory } from "../ipc";
import {
  capRuns,
  clearRuns,
  MAX_KEPT_RUNS,
  MAX_STORED_PROJECTS,
  restoreRuns,
  runIdAllocator,
  runs,
  type RunRecord,
} from "./runHistory";

export { MAX_STORED_PROJECTS };

const PointSchema = z.object({ step: z.number(), value: z.number() });
const SeriesSchema = z.object({
  name: z.string(),
  unit: z.literal("%").optional(),
  points: z.array(PointSchema),
});
const SnapshotSchema = z.object({
  path: z.string(),
  code: z.string(),
  truncated: z.boolean().optional(),
  python: z.string(),
  cwd: z.string(),
  args: z.array(z.string()),
});
const LaunchSchema = z.object({
  path: z.string(),
  python: z.string(),
  cwd: z.string(),
  args: z.array(z.string()),
});
const BestSchema = z.object({ value: z.number(), step: z.number() });
export const RunRecordSchema = z.object({
  id: z.number().int(),
  startedAt: z.number(),
  file: z.string(),
  command: z.string(),
  durationMs: z.number(),
  outcome: z.enum(["ok", "croak", "stopped"]),
  series: z.array(SeriesSchema),
  snapshot: SnapshotSchema.optional(),
  launch: LaunchSchema.optional(),
  ranSavedVersion: z.boolean().optional(),
  exitCode: z.number().nullable().optional(),
  finals: z.record(z.string(), z.number()).optional(),
  best: z.record(z.string(), BestSchema).optional(),
  xUnit: z.enum(["step", "epoch", "sample"]).optional(),
});

export interface StoredProject {
  savedAt: number;
  runs: RunRecord[];
}
export type StoredHistory = Record<string, StoredProject>;

/** Accept whatever is on disk; a bad run is dropped, a bad project too. */
export function parseHistory(input: unknown): StoredHistory {
  const out: StoredHistory = {};
  if (typeof input !== "object" || input === null) return out;
  for (const [root, value] of Object.entries(input as Record<string, unknown>)) {
    if (typeof value !== "object" || value === null) continue;
    const raw = value as Record<string, unknown>;
    if (typeof raw.savedAt !== "number" || !Array.isArray(raw.runs)) continue;
    const kept: RunRecord[] = [];
    for (const run of raw.runs) {
      const parsed = RunRecordSchema.safeParse(run);
      if (parsed.success) kept.push(parsed.data);
    }
    // Older histories can contain duplicate IDs. Keep the first occurrence
    // and reserve even the IDs later in the list before repairing the rest.
    const allocate = runIdAllocator(kept);
    const seen = new Set<number>();
    for (const run of kept) {
      if (seen.has(run.id)) run.id = allocate();
      seen.add(run.id);
    }
    out[root] = { savedAt: raw.savedAt, runs: kept };
  }
  return out;
}

/**
 * The history with `root`'s runs replaced and old projects pruned. The list
 * is already capped by the setting; `MAX_KEPT_RUNS` only guards the file
 * against a list that somehow grew past the setting's own limit.
 */
export function withProject(
  history: StoredHistory,
  root: string,
  list: readonly RunRecord[],
  now = Date.now(),
): StoredHistory {
  const next: StoredHistory = {
    ...history,
    [root]: { savedAt: now, runs: capRuns(list, MAX_KEPT_RUNS) },
  };
  const roots = Object.keys(next).sort((a, b) => (next[b]?.savedAt ?? 0) - (next[a]?.savedAt ?? 0));
  for (const stale of roots.slice(MAX_STORED_PROJECTS)) delete next[stale];
  return next;
}

export async function loadRunHistory(root: string): Promise<RunRecord[]> {
  try {
    await queue;
    const history = parseHistory(await getRunHistory());
    return history[root]?.runs ?? [];
  } catch {
    return [];
  }
}

let queue: Promise<void> = Promise.resolve();

/** Read-modify-write the map; calls are serialised so none clobbers another. */
export function saveRunHistory(root: string, list: readonly RunRecord[]): Promise<void> {
  return updateHistory(root, () => list);
}

/** A process can finish after another project has replaced the visible history. */
export function appendProjectRun(root: string, run: RunRecord, keep: number): Promise<void> {
  return updateHistory(root, (previous) => mergePending(previous, [run], keep));
}

function updateHistory(
  root: string,
  update: (runs: readonly RunRecord[]) => readonly RunRecord[],
): Promise<void> {
  queue = queue.then(async () => {
    const history = parseHistory(await getRunHistory());
    await setRunHistory(withProject(history, root, update(history[root]?.runs ?? [])));
  }, undefined);
  queue = queue.catch(() => undefined);
  return queue;
}

/** The confirmation for clearing history; it names what is removed. */
export function clearHistoryMessage(count: number): string {
  const what = count === 1 ? "the 1 kept run" : `all ${count} kept runs`;
  return `Clear the run history for this project? This removes ${what}: the saved copies of the code, the metrics and the outcomes. Your files are not changed. This cannot be undone.`;
}

/**
 * Forget every kept run of the open project, in memory and on disk, after
 * asking. Returns true when the history was cleared.
 */
export async function clearRunHistory(ask: typeof confirm = confirm): Promise<boolean> {
  const count = runs().length;
  if (count === 0) return false;
  if (!(await ask(clearHistoryMessage(count), { yes: "Clear history", no: "Keep" }))) return false;
  clearRuns();
  return true;
}

/** On a cold start a new run may have been numbered before the stored ids arrived. */
function mergePending(
  previous: readonly RunRecord[],
  pending: readonly RunRecord[],
  keep: number,
): RunRecord[] {
  const allocate = runIdAllocator(previous);
  const added = pending.map((run) => {
    const id = allocate(run.id);
    return id === run.id ? run : { ...run, id };
  });
  return capRuns([...previous, ...added], keep);
}

/**
 * Swap the kept runs when the project changes and save them when they
 * change. Called once from App on mount, like the project settings.
 */
export function installRunHistory(): () => void {
  return createRoot((dispose) => {
    let ready: string | null = null;
    createEffect(
      on(brood, (root) => {
        // Until the read finishes, runs() holds only completions for this
        // visit. Never write this partial list over the project's history.
        ready = null;
        restoreRuns([]);
        if (!root) return;
        let cancelled = false;
        onCleanup(() => {
          cancelled = true;
          // A second switch can happen before even the first read returns.
          // Append to the stored list through the same queue as normal saves.
          if (!ready && runs().length) {
            const pending = runs();
            const keep = settings().run.keepRuns;
            void updateHistory(root, (previous) => mergePending(previous, pending, keep));
          }
        });
        void loadRunHistory(root).then((list) => {
          // Each visit owns its own cancellation flag, including A → B → A.
          if (cancelled) return;
          const pending = runs();
          const merged = pending.length
            ? mergePending(list, pending, settings().run.keepRuns)
            : list;
          restoreRuns(merged);
          ready = root;
          if (pending.length) void saveRunHistory(root, merged);
        });
      }),
    );
    createEffect(
      on(
        runs,
        (list) => {
          if (ready) void saveRunHistory(ready, list);
        },
        { defer: true },
      ),
    );
    return dispose;
  });
}
