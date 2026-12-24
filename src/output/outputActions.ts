/** Things you can do with the console's text: copy it, save it. */
import { setLastCroak } from "../app/state";
import { toast } from "../app/toast";
import { baseName, confirm, pathExists, pickOutputPath, writeText } from "../ipc";
import { output, outputFilename } from "../spawn/controller";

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
  output.flush();
  const contents = `${output.text()}\n`;
  try {
    const target = await pickOutputPath(outputFilename());
    if (!target) return;
    const { path, normalized } = target;
    // A file appearing after the existence check must also be protected.
    const createNew = normalized && !(await pathExists(path));
    if (
      normalized &&
      !createNew &&
      !(await confirm(`${path} already exists. Replace it with this output?`, {
        yes: "Replace",
        no: "Cancel",
      }))
    )
      return;
    await writeText(path, contents, createNew);
    toast(`Saved the output to ${baseName(path)}`, { kind: "success" });
  } catch (err) {
    setLastCroak(
      `Could not save the output. Details: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
