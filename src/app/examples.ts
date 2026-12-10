/**
 * The example programs that ship inside SPAWN, and "Try an example": copy
 * them to a folder the student owns and open it as a project.
 *
 * Two sets. `examples/beginner` is a numbered path through the basics, one
 * idea per file, and is what opens. `examples/tour` shows SPAWN's data and
 * machine-learning features and needs packages a first-week learner will not
 * have; it is copied into a subfolder for later.
 *
 * They are copied rather than opened in place so they can be edited, broken
 * and run freely. A file that already exists is left alone, so trying the
 * examples again never overwrites someone's changes.
 */
import { documentDir } from "@tauri-apps/api/path";

import { joinPath, makeDir, pathExists, writeText } from "../ipc";
import { openBrood, openFile } from "./state";

const beginner = import.meta.glob<string>("../../examples/beginner/*.py", {
  eager: true,
  query: "?raw",
  import: "default",
});
const tour = import.meta.glob<string>("../../examples/tour/*.{py,md}", {
  eager: true,
  query: "?raw",
  import: "default",
});

export interface ExampleFile {
  /** Path inside the examples folder, e.g. `01_hello.py` or `more/train.py`. */
  name: string;
  text: string;
}

/** Subfolder for the data and machine-learning tour. */
export const MORE_FOLDER = "more (data and machine learning)";

function named(sources: Record<string, string>, folder = ""): ExampleFile[] {
  return Object.entries(sources)
    .map(([path, text]) => {
      const file = path.slice(path.lastIndexOf("/") + 1);
      return { name: folder ? `${folder}/${file}` : file, text };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Every bundled example: the beginner set first, then the tour. */
export function exampleFiles(): ExampleFile[] {
  return [...named(beginner), ...named(tour, MORE_FOLDER)];
}

export const EXAMPLES_FOLDER = "SPAWN Examples";
/** The file shown first. */
export const FIRST_EXAMPLE = "01_hello.py";

/** Copy the examples to Documents/SPAWN Examples and open the first one. */
export async function openExamples(): Promise<void> {
  const dir = joinPath(await documentDir(), EXAMPLES_FOLDER);
  if (!(await pathExists(dir))) await makeDir(dir);
  const more = joinPath(dir, MORE_FOLDER);
  if (!(await pathExists(more))) await makeDir(more);
  for (const file of exampleFiles()) {
    const target = joinPath(dir, ...file.name.split("/"));
    if (!(await pathExists(target))) await writeText(target, file.text);
  }
  openBrood(dir);
  await openFile(joinPath(dir, FIRST_EXAMPLE));
}
