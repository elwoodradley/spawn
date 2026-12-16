/**
 * The live pool client. Until a kernel is wired in this is a stub: it reports
 * `cold`, and every request resolves with nothing so the UI around it can be
 * built and tested. `setPoolClient` swaps in the real one.
 */
import { createSignal } from "solid-js";

import type {
  DisplayPayload,
  ExecRequest,
  ExecResult,
  PoolClient,
  PoolEvent,
  PoolStatus,
  TablePage,
  VariableInfo,
} from "./protocol";

const [status, setStatus] = createSignal<PoolStatus>("cold");
export { status as poolStatus, setStatus as setPoolStatus };

/** Listeners for streamed pool events; the output model subscribes. */
const listeners = new Set<(event: PoolEvent) => void>();
export function onPoolEvent(listener: (event: PoolEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function emitPoolEvent(event: PoolEvent): void {
  for (const l of listeners) l(event);
}

/** Said when a page or another view is asked for while no console is running. */
export const CONSOLE_STOPPED =
  "The Interactive Console is not running, so this is from an earlier run. Run the cell again.";

/** A page with no rows: why nothing could be read. */
export function emptyPage(
  rowStart: number,
  status: TablePage["status"],
  message: string | null,
): TablePage {
  return { status, message, rows: [], index: [], rowStart, total: 0, sorted: false, notes: [] };
}

let execCounter = 0;

const stub: PoolClient = {
  status,
  exec: (_request: ExecRequest): Promise<ExecResult> =>
    Promise.resolve({ exec: ++execCounter, ok: false, durationMs: 0 }),
  inspect: (_expression: string): Promise<DisplayPayload | null> => Promise.resolve(null),
  variables: (): Promise<VariableInfo[]> => Promise.resolve([]),
  datasetHealth: () => Promise.resolve(null),
  tableRows: (_ref, rowStart) => Promise.resolve(emptyPage(rowStart, "stopped", CONSOLE_STOPPED)),
  viewAs: () => Promise.resolve({ status: "stopped", message: CONSOLE_STOPPED }),
  matrixCells: () => Promise.resolve([]),
  clearVariables: () => Promise.resolve(false),
  state: () => Promise.resolve(null),
  interrupt: () => Promise.resolve(),
  restart: () => Promise.resolve(),
  shutdown: () => Promise.resolve(),
};

let client: PoolClient = stub;

export function pool(): PoolClient {
  return client;
}

export function setPoolClient(next: PoolClient | null): void {
  client = next ?? stub;
}
