/**
 * Which command installs a package for the selected interpreter. Pure, so
 * the rule that matters, never install into the system Python, is tested.
 */
import type { CandidateSource } from "../ipc";

export interface InstallInput {
  packageName: string;
  /** Path of uv, or null when it is not installed. */
  uv: string | null;
  interpreter: string | null;
  interpreterSource: CandidateSource | null;
  projectRoot: string | null;
  hasPyproject: boolean;
}

export type InstallPlan =
  | { kind: "select-interpreter"; label: string; reason: string }
  | { kind: "command"; program: string; args: string[]; cwd: string | null; display: string };

/**
 * Which command installs a package here. The project's own .venv with a
 * pyproject gets `uv add` (it records the dependency); any other
 * non-system interpreter gets `uv pip install --python <it>`, or `-m pip`
 * when uv is missing. The system Python is never touched.
 */
/**
 * The operating system's own Python by its path, the same prefixes the
 * interpreter discovery labels "system". Checked as well as the source,
 * because a browsed-to `/usr/bin/python3.12` is labelled "custom" and a
 * selection missing from the candidate list has no source at all.
 */
const SYSTEM_PYTHON = [
  "/usr/bin/python",
  "/bin/python",
  "/System/Library/",
  "/Library/Developer/CommandLineTools/",
  "/Applications/Xcode.app/",
];

export function isSystemPython(path: string): boolean {
  const unix = path.replace(/\\/g, "/");
  return SYSTEM_PYTHON.some((prefix) => unix.startsWith(prefix));
}

export function installPlan(input: InstallInput): InstallPlan {
  const { packageName, uv, interpreter, interpreterSource, projectRoot, hasPyproject } = input;
  // A Python shared by the whole computer: the system's own, Homebrew's, or
  // one uv manages. Installing into those is refused by the tools themselves
  // ("externally managed"), so the button would only ever fail there.
  const shared =
    interpreterSource === "system" ||
    interpreterSource === "homebrew" ||
    interpreterSource === "uvManaged";
  if (!interpreter || shared || isSystemPython(interpreter)) {
    return {
      kind: "select-interpreter",
      label: "Set up this project first",
      reason: interpreter
        ? "This Python is shared by the whole computer, so SPAWN does not install into it. Create an environment for this project (a folder inside it where its packages live), then install there."
        : "SPAWN does not know which Python to use yet.",
    };
  }
  if (uv && interpreterSource === "broodVenv" && hasPyproject && projectRoot) {
    return {
      kind: "command",
      program: uv,
      args: ["add", packageName],
      cwd: projectRoot,
      display: `uv add ${packageName}`,
    };
  }
  if (uv) {
    return {
      kind: "command",
      program: uv,
      args: ["pip", "install", "--python", interpreter, packageName],
      cwd: projectRoot,
      display: `uv pip install --python ${interpreter} ${packageName}`,
    };
  }
  return {
    kind: "command",
    program: interpreter,
    args: ["-m", "pip", "install", packageName],
    cwd: projectRoot,
    display: `python -m pip install ${packageName}`,
  };
}
