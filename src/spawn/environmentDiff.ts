/**
 * What differed around two runs besides their code: the Python that ran them
 * and the folder they ran in. Plain sentences for the comparison, shown next
 * to the code diff, because a changed result is not always a changed file.
 */
import { launchOf, type RunRecord } from "./runHistory";

/** One sentence per difference; empty when both runs started the same way. */
export function environmentDifferences(a: RunRecord, b: RunRecord): string[] {
  const from = launchOf(a);
  const to = launchOf(b);
  if (!from || !to) {
    const unknown = [a, b].filter((run) => !launchOf(run)).map((run) => `#${run.id}`);
    const which = unknown.length === 2 ? `Runs ${unknown.join(" and ")}` : `Run ${unknown[0]}`;
    return [
      `${which} did not record ${unknown.length === 2 ? "their" : "its"} Python or folder, so SPAWN cannot tell whether they changed.`,
    ];
  }
  const out: string[] = [];
  if (from.python !== to.python) {
    out.push(
      `These runs used different Pythons: ${from.python} and ${to.python}. Installed packages can differ between them.`,
    );
  }
  if (from.cwd !== to.cwd) {
    out.push(
      `These runs ran in different folders: ${from.cwd} and ${to.cwd}. A file opened by name, such as open("data.csv"), is looked for in that folder.`,
    );
  }
  return out;
}

/** What a kept run does and does not hold, for wherever history is shown. */
export const HISTORY_LIMITS =
  "A run keeps a copy of the file you ran. Files it imports, data files and installed packages are not saved.";
