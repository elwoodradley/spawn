/**
 * The example programs that ship inside SPAWN, and "Try an example": copy
 * them to a folder the student owns and open it as a project.
 *
 * Three sets, all copied to `Documents/SPAWN Examples` whichever one the
 * student picks, so the others are there to find later:
 *
 * - `examples/beginner`, "Python basics": a numbered path through the
 *   language, one idea per file, at the top of the folder.
 * - `examples/first_model`, "My first model": five exercises and the small
 *   table they use, in a subfolder.
 * - `examples/tour`: one file per SPAWN feature, in a subfolder. Not offered
 *   on the start page; it is for people looking around the app.
 *
 * They are copied rather than opened in place so they can be edited, broken
 * and run freely. A file that already exists is left alone, so trying the
 * examples again never overwrites someone's changes.
 */
import { documentDir } from "@tauri-apps/api/path";

import { joinPath, makeDir, pathExists, renamePath, writeText } from "../ipc";
import { resetExampleOutput } from "../spawn/controller";
import { openBrood, openFile } from "./state";

const beginner = import.meta.glob<string>("../../examples/beginner/*.py", {
  eager: true,
  query: "?raw",
  import: "default",
});
// make_fruit.py writes fruit.csv. It is a tool for contributors, not an exercise.
const firstModel = import.meta.glob<string>(
  ["../../examples/first_model/*.{py,md,csv}", "!**/make_fruit.py"],
  { eager: true, query: "?raw", import: "default" },
);
const tour = import.meta.glob<string>("../../examples/tour/*.{py,md}", {
  eager: true,
  query: "?raw",
  import: "default",
});

export interface ExampleFile {
  /** Path inside the examples folder, e.g. `01_hello.py` or `feature tour/train.py`. */
  name: string;
  text: string;
}

/** Subfolder for the "My first model" exercises. */
export const FIRST_MODEL_FOLDER = "my first model";
/** Subfolder for the tour of SPAWN's features. */
export const TOUR_FOLDER = "feature tour";
/** What the tour's subfolder was called before it was renamed. */
export const OLD_TOUR_FOLDER = "more (data and machine learning)";

function named(sources: Record<string, string>, folder = ""): ExampleFile[] {
  return Object.entries(sources)
    .map(([path, text]) => {
      const file = path.slice(path.lastIndexOf("/") + 1);
      return { name: folder ? `${folder}/${file}` : file, text: text.replace(/\r\n/g, "\n") };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Every bundled example: Python basics first, then My first model, then the tour. */
export function exampleFiles(): ExampleFile[] {
  return [
    ...named(beginner),
    ...named(firstModel, FIRST_MODEL_FOLDER),
    ...named(tour, TOUR_FOLDER),
  ];
}

export const EXAMPLES_FOLDER = "SPAWN Examples";

/** The two starting points on the start page. */
export type ExampleSet = "basics" | "firstModel";

/** The file shown first for each starting point, as a path inside the examples folder. */
export const FIRST_FILE: Record<ExampleSet, string> = {
  basics: "01_hello.py",
  firstModel: `${FIRST_MODEL_FOLDER}/1_count_empty_cells.py`,
};

/**
 * Someone who tried the examples before the tour was renamed has it under
 * the old name, perhaps with their own changes. Rename their folder so
 * their files come along and there is one tour, not two. If both names
 * exist the student made one of them: leave both alone. If the rename
 * fails (a file in it is open elsewhere, say), their folder stays as it is
 * and the tour is copied under the new name beside it.
 */
async function carryOverOldTour(dir: string): Promise<void> {
  const before = joinPath(dir, OLD_TOUR_FOLDER);
  const after = joinPath(dir, TOUR_FOLDER);
  if (!(await pathExists(before)) || (await pathExists(after))) return;
  try {
    await renamePath(before, after);
  } catch {
    // Nothing is lost: the old folder is still there.
  }
}

/** Copy the examples to Documents/SPAWN Examples and open the first file of `set`. */
export async function openExamples(set: ExampleSet = "basics"): Promise<void> {
  const dir = joinPath(await documentDir(), EXAMPLES_FOLDER);
  if (!(await pathExists(dir))) await makeDir(dir);
  await carryOverOldTour(dir);
  for (const folder of [FIRST_MODEL_FOLDER, TOUR_FOLDER]) {
    const sub = joinPath(dir, folder);
    if (!(await pathExists(sub))) await makeDir(sub);
  }
  for (const file of exampleFiles()) {
    const target = joinPath(dir, ...file.name.split("/"));
    if (!(await pathExists(target))) await writeText(target, file.text);
  }
  openBrood(dir);
  await openFile(joinPath(dir, ...FIRST_FILE[set].split("/")));
  resetExampleOutput();
}
