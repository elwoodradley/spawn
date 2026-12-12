/**
 * Process IPC: the TypeScript side of a spawn.
 *
 * Rust gives us a process id and streams `ProcEvent`s over a `Channel`, in
 * order. This module is the only place that knows the command names.
 */
import { Channel, invoke } from "@tauri-apps/api/core";

export type ProcEvent =
  | { kind: "started"; pid: number | null }
  | { kind: "stdout"; text: string }
  | { kind: "stderr"; text: string }
  | { kind: "exit"; code: number | null; signal: number | null }
  | { kind: "croak"; message: string };

export interface SpawnRequest {
  program: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  /**
   * Pace output to what the page can draw. The caller must then call the
   * `ack` handed to its event callback once each stdout or stderr event has
   * been drawn; Rust holds the next batch until it does (or a second passes).
   */
  flowControl?: boolean;
  /** A folder to put first on the child's PYTHONPATH. */
  pythonPath?: string;
}

export interface ProcHandle {
  readonly id: number;
  /** Write to the child's stdin. Include the newline yourself. */
  write(data: string): Promise<void>;
  /** Send EOF; Python's input() raises EOFError after this. */
  closeStdin(): Promise<void>;
  kill(): Promise<void>;
}

export async function spawnProcess(
  request: SpawnRequest,
  onEvent: (event: ProcEvent, ack: () => void) => void,
): Promise<ProcHandle> {
  const channel = new Channel<ProcEvent>();
  // Output can arrive before the id does, so an acknowledgement waits for it.
  let resolveId: (id: number) => void = () => {};
  const idReady = new Promise<number>((resolve) => (resolveId = resolve));
  const ack = () => {
    void idReady.then((id) => invoke("proc_ack", { id })).catch(() => {});
  };
  channel.onmessage = (event) => onEvent(event, ack);
  const id = await invoke<number>("proc_spawn", {
    request: {
      ...request,
      args: request.args,
      env: request.env ?? {},
      flowControl: request.flowControl ?? false,
      pythonPath: request.pythonPath ?? null,
    },
    onEvent: channel,
  });
  resolveId(id);
  return {
    id,
    write: (data) => invoke("proc_write", { id, data }),
    closeStdin: () => invoke("proc_close_stdin", { id }),
    kill: () => invoke("proc_kill", { id }),
  };
}

let runSupport: Promise<string> | null = null;

/**
 * The folder holding SPAWN's helpers for programs started with Run (the
 * matplotlib backend that shows charts in the results). Written once per
 * app start; pass it as `pythonPath`.
 */
export function runSupportDir(): Promise<string> {
  runSupport ??= invoke<string>("run_support_dir").catch((err: unknown) => {
    runSupport = null;
    throw err;
  });
  return runSupport;
}
