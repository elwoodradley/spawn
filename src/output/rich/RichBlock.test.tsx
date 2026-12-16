// @vitest-environment jsdom
import { render } from "solid-js/web";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ArrayPayload, MatrixPayload, ViewReply } from "../../pool/protocol";

const viewAs = vi.fn<(ref: string, view: "images") => Promise<ViewReply>>();
vi.mock("../../pool/client", () => ({ pool: () => ({ viewAs }) }));
vi.mock("../../app/toast", () => ({ toast: vi.fn() }));
// The traceback card reaches into the editor; it is not what is tested here.
vi.mock("./ErrorBlock", () => ({ default: () => null }));

const { default: RichBlock } = await import("./RichBlock");
const { samples } = await import("./samples");

// jsdom has no canvas; the heatmap draws nothing when there is no context.
HTMLCanvasElement.prototype.getContext = () => null;

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function mount(payload: ArrayPayload | MatrixPayload) {
  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(() => <RichBlock payload={payload} />, host);
  const button = (text: string) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent === text);
  return { host, dispose, button };
}

const matrix = samples.matrix as MatrixPayload;
const square: ArrayPayload = {
  ...(samples.array as ArrayPayload),
  shape: [3, 3],
  preview: matrix.values,
  previewAxes: [0, 1],
};

describe("RichBlock views", () => {
  beforeEach(() => viewAs.mockReset());

  it("draws an ambiguous square array as an array until the student asks otherwise", () => {
    const t = mount({ ...square, asMatrix: matrix });
    expect(t.host.querySelector(".sp-rich--array")).not.toBeNull();
    expect(t.host.textContent).not.toContain("accuracy");
    t.button("View as confusion matrix")?.click();
    expect(t.host.querySelector(".sp-rich--matrix")).not.toBeNull();
    expect(t.host.textContent).toContain("because you chose this view");
    expect(t.host.textContent).toContain("accuracy");
    t.button("View as array")?.click();
    expect(t.host.querySelector(".sp-rich--array")).not.toBeNull();
    expect(t.host.querySelector(".sp-rich--matrix")).toBeNull();
    t.dispose();
  });

  it("labels an automatic confusion matrix with its evidence and offers the array", () => {
    const t = mount({
      ...matrix,
      because: "y_true and y_pred give exactly these counts",
      neutral: square,
    });
    expect(t.host.textContent).toContain(
      "Shown as a confusion matrix because y_true and y_pred give exactly these counts.",
    );
    t.button("View as array")?.click();
    expect(t.host.querySelector(".sp-rich--array")).not.toBeNull();
    t.button("View as confusion matrix")?.click();
    expect(t.host.querySelector(".sp-rich--matrix")).not.toBeNull();
    t.dispose();
  });

  it("asks the console for images on request, and says why when it cannot", async () => {
    viewAs.mockResolvedValueOnce({
      status: "gone",
      message: "This array is no longer in memory; run the cell again.",
    });
    const t = mount({ ...(samples.array as ArrayPayload), imagesRef: "a1-3" });
    expect(viewAs).not.toHaveBeenCalled();
    t.button("View as images")?.click();
    await tick();
    expect(viewAs).toHaveBeenCalledWith("a1-3", "images");
    expect(t.host.querySelector('[role="status"]')?.textContent).toBe(
      "Could not draw this as images. This array is no longer in memory; run the cell again.",
    );
    expect(t.host.querySelector(".sp-rich--array")).not.toBeNull();

    viewAs.mockResolvedValueOnce({ status: "ok", payload: samples.images });
    t.button("View as images")?.click();
    await tick();
    expect(t.host.querySelector(".sp-rich--images")).not.toBeNull();
    expect(t.host.textContent).toContain("Shown as images because you chose this view.");
    t.button("View as array")?.click();
    expect(t.host.querySelector(".sp-rich--array")).not.toBeNull();
    t.dispose();
  });
});
