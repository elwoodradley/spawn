/** Things you can do with the console's text: copy it, save it. */
import { setLastCroak } from "../app/state";
import { toast } from "../app/toast";
import { baseName, pickSavePath, writeText } from "../ipc";
import { output, spawnCommand } from "../spawn/controller";

export async function copyOutput(): Promise<void> {
  try {
    await navigator.clipboard.writeText(output.text());
    // A notice, not a line in the output: a line would become part of the
    // next copy, and would end a question the program is waiting on.
    const count = output.lines.length;
    toast(`Copied ${count.toLocaleString()} line${count === 1 ? "" : "s"}`, { kind: "success" });
  } catch {
    setLastCroak("Could not copy the output. Try again.");
  }
}

export async function saveOutput(): Promise<void> {
  const ran = spawnCommand();
  const stem = ran ? baseName(ran.args[ran.args.length - 1] ?? "run").replace(/\.py$/, "") : "run";
  const path = await pickSavePath(`${stem}-output.txt`);
  if (!path) return;
  try {
    await writeText(path, `${output.text()}\n`);
    toast(`Saved the output to ${baseName(path)}`, { kind: "success" });
  } catch (err) {
    setLastCroak(
      `Could not save the output. Details: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
