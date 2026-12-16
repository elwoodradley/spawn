/**
 * The words on a dataset card that say where its report comes from and what
 * it assumed: which run it describes, and which column it took as the
 * target. Pure, so the wording is tested.
 */
import type { DatasetChecked, DatasetHealth, DatasetTarget, TargetChoice } from "../pool/protocol";

const two = (n: number) => String(n).padStart(2, "0");

/** Local wall-clock time, 24-hour, the same on every system. */
export function clockTime(at: number): string {
  const d = new Date(at);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

function baseName(file: string): string {
  return file.split(/[\\/]/).pop() ?? file;
}

/** What ran just before the report was made. */
function ranWhat(checked: DatasetChecked): string {
  const where = checked.file ? baseName(checked.file) : null;
  switch (checked.scope) {
    case "file":
      return where ? `${where} ran` : "a file ran";
    case "selection":
      return where ? `the selection at line ${checked.line} of ${where} ran` : "a selection ran";
    case "expression":
      return "an expression ran in the Interactive Console";
    case "cell":
      return where ? `the cell at line ${checked.line} of ${where} ran` : "a cell ran";
  }
}

/**
 * Which run a report describes. The first report follows the cell that
 * created or reshaped the variable; a later one is the student's own
 * "Check again" and reads the values as they are at that moment.
 */
export function checkedCaption(
  checked: DatasetChecked | undefined,
  recheckedAt: number | null,
): string | null {
  if (recheckedAt !== null)
    return `Checked again at ${clockTime(recheckedAt)}, at your request: this is the variable as it is now.`;
  if (!checked) return null;
  return `Checked at ${clockTime(checked.at)}, after ${ranWhat(checked)}. Later changes are not in this report until you check again.`;
}

/** What the card says about the target the checks used. */
export function targetCaption(target: DatasetTarget | undefined): string | null {
  if (!target) return null;
  switch (target.how) {
    case "name":
    case "last":
      return `Target (a guess): ${target.name}, because ${target.why}. Class balance and leakage are judged against it; choose another column if the guess is wrong.`;
    case "chosen":
      return `Target: ${target.name} (your choice). Class balance and leakage are judged against it.`;
    case "off":
      return "No target, as you chose: class balance and leakage were not checked.";
    case "missing":
      return `Target: ${target.why ?? `${target.name} was not found`}. Class balance and leakage were not checked.`;
    case "none":
      return "No column looked like a target, so class balance and leakage were not checked. Choose the column you want to predict, if there is one.";
  }
}

/** Values of the target select: the two fixed ones, then one per column by position. */
export const GUESS = "guess";
export const NO_TARGET = "none";

export function targetOptions(health: DatasetHealth): { value: string; label: string }[] {
  return [
    { value: GUESS, label: "Guess for me" },
    { value: NO_TARGET, label: "No target" },
    ...health.columns.map((c, i) => ({ value: `c${i}`, label: c.name })),
  ];
}

/** The select value that matches a report. */
export function targetValue(health: DatasetHealth): string {
  const target = health.target;
  if (target?.how === "off") return NO_TARGET;
  if (target?.how === "chosen") {
    const i = health.columns.findIndex((c) => c.name === target.name);
    if (i >= 0) return `c${i}`;
  }
  return GUESS;
}

/** What to send the console for a select value. */
export function targetChoice(health: DatasetHealth, value: string): TargetChoice {
  if (value === NO_TARGET) return false;
  const match = /^c(\d+)$/.exec(value);
  const column = match ? health.columns[Number(match[1])] : undefined;
  return column ? column.name : null;
}
