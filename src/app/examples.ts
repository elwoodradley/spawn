/**
 * The example programs that ship inside SPAWN, and "Try an example": copy
 * them to a folder the student owns and open it as a project.
 *
 * They are copied rather than opened in place so they can be edited, broken
 * and run freely. A file that already exists is left alone, so trying the
 * examples again never overwrites someone's changes.
 */
import { documentDir } from "@tauri-apps/api/path";

import { joinPath, makeDir, pathExists, writeText } from "../ipc";
import { openBrood, openFile } from "./state";

const sources = import.meta.glob<string>("../../examples/tour/*.{py,md}", {
  eager: true,
  query: "?raw",
  import: "default",
});

export interface ExampleFile {
  name: string;
  text: string;
}

/** Every bundled example as a file name and its text, in name order. */
export function exampleFiles(): ExampleFile[] {
  return Object.entries(sources)
    .map(([path, text]) => ({ name: path.slice(path.lastIndexOf("/") + 1), text }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const EXAMPLES_FOLDER = "SPAWN Examples";
/** The file shown first: the smallest complete program. */
export const FIRST_EXAMPLE = "main.py";

/** Copy the examples to Documents/SPAWN Examples and open them. */
export async function openExamples(): Promise<void> {
  const dir = joinPath(await documentDir(), EXAMPLES_FOLDER);
  if (!(await pathExists(dir))) await makeDir(dir);
  for (const file of exampleFiles()) {
    const target = joinPath(dir, file.name);
    if (!(await pathExists(target))) await writeText(target, file.text);
  }
  openBrood(dir);
  await openFile(joinPath(dir, FIRST_EXAMPLE));
}
