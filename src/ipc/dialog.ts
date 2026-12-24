/** Native dialogs. */
import { ask, message, open, save } from "@tauri-apps/plugin-dialog";

export async function pickFolder(defaultPath?: string): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false, defaultPath });
  return typeof picked === "string" ? picked : null;
}

export async function pickFile(
  defaultPath?: string,
  kind: "document" | "interpreter" = "document",
): Promise<string | null> {
  const picked = await open({
    directory: false,
    multiple: false,
    defaultPath,
    // macOS combines filters, so even "All files" can exclude datasets.
    // Python executables often have no extension on Unix.
    filters:
      kind === "interpreter" || /mac/i.test(navigator.platform)
        ? undefined
        : [
            { name: "Python and Word handouts", extensions: ["py", "pyw", "pyi", "docx"] },
            { name: "All files", extensions: ["*"] },
          ],
  });
  return typeof picked === "string" ? picked : null;
}

export async function pickSavePath(defaultPath?: string): Promise<string | null> {
  return save({ defaultPath, filters: [{ name: "Python", extensions: ["py"] }] });
}

/** Only the exact name returned by the dialog has native overwrite protection. */
export async function pickOutputPath(defaultPath: string): Promise<{
  path: string;
  normalized: boolean;
} | null> {
  const path = await save({
    defaultPath,
    filters: [
      { name: "Plain text", extensions: ["txt"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  if (!path) return null;
  const normalized = !/\.[^./\\]+$/.test(path);
  return { path: normalized ? path.replace(/\.*$/, ".txt") : path, normalized };
}

/** Save dialog for an image export; `ext` is `png` or `svg`. */
export async function pickSaveImage(
  defaultName: string,
  ext: "png" | "svg",
): Promise<string | null> {
  return save({
    defaultPath: defaultName,
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
}

/**
 * Ask before something that cannot be undone. `yes` and `no` name the two
 * buttons after what they do ("Delete" / "Keep"); a bare Yes / No makes the
 * reader work out which answer is the safe one.
 */
export function confirm(
  message: string,
  labels: { yes?: string; no?: string } = {},
  title = "SPAWN",
): Promise<boolean> {
  return ask(message, {
    title,
    kind: "warning",
    okLabel: labels.yes,
    cancelLabel: labels.no,
  });
}

export type SaveChoice = "save" | "discard" | "cancel";

/**
 * Ask what to do with unsaved changes: save them, throw them away, or go
 * back. Three named buttons, so the safe answer is one click and nobody has
 * to cancel, find Save, and try again.
 */
export async function askToSave(
  text: string,
  labels: { save: string; discard: string; cancel: string },
  title = "SPAWN",
): Promise<SaveChoice> {
  const result = await message(text, {
    title,
    kind: "warning",
    buttons: { yes: labels.save, no: labels.discard, cancel: labels.cancel },
  });
  return saveChoice(result, labels);
}

/** The dialog answers with a generic word on some systems and the button's own text on others. */
export function saveChoice(result: string, labels: { save: string; discard: string }): SaveChoice {
  if (result === "Yes" || result === labels.save) return "save";
  if (result === "No" || result === labels.discard) return "discard";
  return "cancel";
}
