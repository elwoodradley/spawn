/**
 * Which other way a value can be drawn, and what to say about the way it is
 * drawn now. A shape is only a guess at what an array means: a square array
 * of whole numbers may be a confusion matrix, an adjacency matrix or a small
 * picture. So the console sends the plain view unless something supports
 * another, says what a supported view rests on, and the card offers the
 * other view either way. Pure, so the wording is tested.
 */
import type { DisplayPayload } from "../../pool/protocol";

export interface ViewChoice {
  label: string;
  /** What choosing it means, for the tooltip. */
  title: string;
  /** A payload already at hand, the original one, or one to ask the console for. */
  target: DisplayPayload | "original" | { request: "images"; ref: string };
}

export interface ViewInfo {
  /** Why the value is drawn this way, when that was an inference or a choice. */
  note: string | null;
  choices: ViewChoice[];
}

const MATRIX_TITLE =
  "Read rows as the true class and columns as the predicted class. Nothing in the numbers says that is what they are; choose this if you know it.";
const IMAGES_TITLE =
  "Draw each slice as a picture. Nothing in the shape says these are images; choose this if you know they are.";

const NAMES: Partial<Record<DisplayPayload["kind"], string>> = {
  array: "array",
  table: "table",
  matrix: "confusion matrix",
  images: "images",
};

/** `original` is what the console sent; `shown` is that, or the view the student switched to. */
export function viewInfo(original: DisplayPayload, shown: DisplayPayload): ViewInfo {
  if (shown !== original) {
    const back: ViewChoice = {
      label: `View as ${NAMES[original.kind] ?? "before"}`,
      title: "Go back to the view the Interactive Console sent.",
      target: "original",
    };
    if (shown.kind === "matrix")
      return {
        note: "Shown as a confusion matrix because you chose this view. Accuracy, precision and recall only mean something here if rows are true classes and columns are predictions.",
        choices: [back],
      };
    if (shown.kind === "images")
      return { note: "Shown as images because you chose this view.", choices: [back] };
    return { note: null, choices: [back] };
  }

  const choices: ViewChoice[] = [];
  let note: string | null = null;
  if (original.kind === "array" || original.kind === "table") {
    if (original.asMatrix)
      choices.push({
        label: "View as confusion matrix",
        title: MATRIX_TITLE,
        target: original.asMatrix,
      });
    if (original.kind === "array" && original.imagesRef)
      choices.push({
        label: "View as images",
        title: IMAGES_TITLE,
        target: { request: "images", ref: original.imagesRef },
      });
  } else if (original.kind === "matrix" || original.kind === "images") {
    if (original.because)
      note = `Shown as ${original.kind === "matrix" ? "a confusion matrix" : "images"} because ${original.because}.`;
    if (original.neutral)
      choices.push({
        label: `View as ${NAMES[original.neutral.kind] ?? "array"}`,
        title: "Show the plain values instead, if this reading is not right.",
        target: original.neutral,
      });
  }
  return { note, choices };
}
