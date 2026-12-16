import { describe, expect, it } from "vitest";

import type { ArrayPayload, DisplayPayload, MatrixPayload } from "../../pool/protocol";
import { samples } from "./samples";
import { viewInfo } from "./views";

const array = samples.array as ArrayPayload;
const matrix = samples.matrix as MatrixPayload;

describe("viewInfo", () => {
  it("offers nothing and says nothing for a value with one reading", () => {
    expect(viewInfo(array, array)).toEqual({ note: null, choices: [] });
    expect(viewInfo(samples.text, samples.text)).toEqual({ note: null, choices: [] });
  });

  it("keeps an ambiguous square array plain and only offers the confusion matrix", () => {
    const square: ArrayPayload = { ...array, shape: [3, 3], asMatrix: matrix };
    const info = viewInfo(square, square);
    expect(info.note).toBeNull();
    expect(info.choices.map((c) => c.label)).toEqual(["View as confusion matrix"]);
    expect(info.choices[0]?.target).toBe(matrix);
    expect(info.choices[0]?.title).toContain("Nothing in the numbers says");
  });

  it("says the matrix is the student's choice once chosen, and leads back", () => {
    const square: ArrayPayload = { ...array, shape: [3, 3], asMatrix: matrix };
    const info = viewInfo(square, matrix);
    expect(info.note).toMatch(/^Shown as a confusion matrix because you chose this view\./);
    expect(info.note).toContain("only mean something here if rows are true classes");
    expect(info.choices).toEqual([
      expect.objectContaining({ label: "View as array", target: "original" }),
    ]);
  });

  it("states the evidence for an automatic confusion matrix and offers the plain view", () => {
    const auto: MatrixPayload = {
      ...matrix,
      because: "y_true and y_pred in your variables give exactly these counts",
      neutral: array,
    };
    const info = viewInfo(auto, auto);
    expect(info.note).toBe(
      "Shown as a confusion matrix because y_true and y_pred in your variables give exactly these counts.",
    );
    expect(info.choices.map((c) => [c.label, c.target])).toEqual([["View as array", array]]);
    // On the plain view the way back is named after the original.
    expect(viewInfo(auto, array)).toEqual({
      note: null,
      choices: [expect.objectContaining({ label: "View as confusion matrix", target: "original" })],
    });
  });

  it("offers a crosstab's plain table by name", () => {
    const auto: MatrixPayload = { ...matrix, because: "x", neutral: samples.table as never };
    expect(viewInfo(auto, auto).choices[0]?.label).toBe("View as table");
    const table = { ...samples.table, asMatrix: matrix } as DisplayPayload;
    expect(viewInfo(table, table).choices[0]?.label).toBe("View as confusion matrix");
  });

  it("asks the console for images only when the student wants them", () => {
    const stack: ArrayPayload = { ...array, imagesRef: "a1-7" };
    const info = viewInfo(stack, stack);
    expect(info.choices).toEqual([
      expect.objectContaining({
        label: "View as images",
        target: { request: "images", ref: "a1-7" },
      }),
    ]);
    expect(viewInfo(stack, samples.images).note).toBe(
      "Shown as images because you chose this view.",
    );
    const auto = { ...samples.images, because: "it holds uint8 values", neutral: array };
    expect(viewInfo(auto as DisplayPayload, auto as DisplayPayload).note).toBe(
      "Shown as images because it holds uint8 values.",
    );
  });
});
