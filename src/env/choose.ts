/**
 * Which interpreter to use when a project opens. Pure, so it is testable:
 * the saved per-project choice wins; otherwise the first candidate that is
 * not the operating system's own Python; the system Python only when it is
 * the only option, and then with a warning the chrome shows.
 */
import type { Candidate } from "../ipc";

export interface Choice {
  path: string | null;
  warning: string | null;
}

export function chooseInterpreter(candidates: readonly Candidate[], saved: string | null): Choice {
  if (saved && candidates.some((c) => c.path === saved)) {
    const picked = candidates.find((c) => c.path === saved);
    return { path: saved, warning: picked ? systemWarning(picked) : null };
  }
  const preferred = candidates.find((c) => c.source !== "system");
  if (preferred) return { path: preferred.path, warning: null };
  const only = candidates[0];
  if (!only) return { path: null, warning: null };
  return { path: only.path, warning: systemWarning(only) };
}

export function systemWarning(candidate: Candidate): string | null {
  if (candidate.source !== "system") return null;
  const version = candidate.version ? ` (${candidate.version})` : "";
  return `Using the system Python at ${candidate.path}${version}. Projects usually want their own environment: create a .venv from Select Python Interpreter.`;
}

/** Does this look like a full path, on any system? `C:\\x`, `/x`, `\\\\server\\x`. */
export function isAbsolutePath(path: string): boolean {
  return /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(path);
}

/**
 * The saved choice, if it can be trusted. Builds before 0.1.1 could save a
 * path with the home folder missing (".local/bin/python3.14"), which only
 * works from one folder; such a value is forgotten and chosen afresh.
 */
export function usableSaved(saved: string | null): string | null {
  return saved !== null && isAbsolutePath(saved) ? saved : null;
}

/** Generic aliases need a successful argument-based Python probe. */
export function isPythonAlias(path: string): boolean {
  return /^(?:[a-z]:|\\\\).*?[\\/]WindowsApps[\\/]python3?\.exe$/i.test(path);
}

/** A project may also contain unrelated files called python or bin/python.
 * Only search the selected folder itself when its role is explicit. */
export function pythonLocations(environment: boolean, bin: boolean): string[] {
  const names = ["python", "python3"];
  if (environment) return names.map((name) => "bin/" + name);
  if (bin) return names;
  return [".venv", "venv", ".env"].flatMap((dir) => names.map((name) => dir + "/bin/" + name));
}

/**
 * What to run when the selected Python cannot be found: the project's own
 * environment first, then whatever `python3` (or `python`) is on PATH.
 * Null when there is nothing to fall back to.
 */
export function fallbackInterpreter(
  missing: string,
  candidates: readonly Candidate[],
  onPath: readonly (string | null)[],
): string | null {
  const venv = candidates.find((c) => c.source === "broodVenv" && c.path !== missing);
  if (venv) return venv.path;
  return onPath.find((p): p is string => p !== null && p !== missing) ?? null;
}
