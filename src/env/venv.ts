/**
 * Create the project's own environment with uv, from the picker. Lives apart
 * from the store because it needs the Output panel, and the run controller
 * needs the store: importing both here keeps the modules acyclic.
 */
import { createSignal } from "solid-js";

import { brood } from "../app/state";
import { spawnProcess } from "../ipc";
import { output } from "../spawn/controller";
import {
  candidates,
  refreshInterpreters,
  selectedInterpreter,
  selectInterpreter,
  setEnvError,
  setMetamorphosisOpen,
  uvAvailable,
} from "./store";

/** True while `uv venv` / `uv sync` runs from the picker. */
const [creatingVenv, setCreatingVenv] = createSignal(false);
export { creatingVenv };

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * `uv venv`, or `uv sync` when asked (creates .venv and installs the
 * dependencies declared in pyproject.toml). Output streams to the Output
 * panel; on success the new interpreter is selected. Never runs without the
 * person's click.
 */
/** How to create `.venv`: with uv when it is there, with Python itself otherwise. */
export function venvCommand(
  uv: string | null,
  python: string | null,
  sync: boolean,
): { program: string; args: string[]; display: string } | null {
  if (uv) {
    const args = sync ? ["sync"] : ["venv"];
    return { program: uv, args, display: `uv ${args.join(" ")}` };
  }
  if (!python || sync) return null;
  return { program: python, args: ["-m", "venv", ".venv"], display: "python -m venv .venv" };
}

export async function createProjectVenv(sync: boolean): Promise<void> {
  const root = brood();
  const uv = uvAvailable();
  if (!root || creatingVenv()) return;
  // Without uv, Python can still make an environment by itself. That is the
  // way forward on a fresh machine with nothing but the system Python.
  const python = selectedInterpreter();
  const command = venvCommand(uv, python, sync);
  if (!command) return;
  const { program, args, display } = command;
  setCreatingVenv(true);
  setEnvError(null);
  output.system(`Creating an environment for this project (${display})`);
  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      spawnProcess({ program, args, cwd: root, env: {} }, (event) => {
        if (event.kind === "stdout") output.append("stdout", event.text);
        else if (event.kind === "stderr") output.append("stderr", event.text);
        else if (event.kind === "exit") resolve(event.code);
        else if (event.kind === "croak") reject(new Error(event.message));
      }).catch(reject);
    });
    if (code !== 0) {
      setEnvError("Creating the environment did not work. The results show what went wrong.");
      return;
    }
    output.system("The environment is ready. Packages you install now go into this project.", "ok");
    await refreshInterpreters(root);
    const created = candidates().find((c) => c.source === "broodVenv");
    if (created) await selectInterpreter(created.path);
    // Done: get out of the way of the results, where the outcome is shown.
    setMetamorphosisOpen(false);
  } catch (err) {
    setEnvError(describe(err));
  } finally {
    setCreatingVenv(false);
  }
}
