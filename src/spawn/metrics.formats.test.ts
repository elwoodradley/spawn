/**
 * Printed training-log formats, end to end: each line goes through the parser
 * (`MetricsModel`) and on through what builds the charts (`promote`, then
 * `groupSeries`), the same path the Metrics tab takes.
 */
import { describe, expect, it } from "vitest";

import { MetricsModel } from "./metrics";
import { groupSeries } from "./pairs";
import { promote } from "./promote";

function run(lines: readonly string[]) {
  const m = new MetricsModel();
  for (const line of lines) m.feed(`${line}\n`);
  m.flush();
  const points = (name: string) =>
    m.series.find((s) => s.name === name)?.points.map((p) => [p.step, p.value]);
  /** Chart groups for series of at least `min` points, as `metric: train | val | others`. */
  const charts = (min = 1) =>
    groupSeries(promote(m.series, min).charted).map((g) => ({
      metric: g.metric,
      train: g.train?.name,
      val: g.val?.name,
      others: g.others.map((s) => s.name),
    }));
  return { m, points, charts, names: m.series.map((s) => s.name) };
}

describe("Train Loss: 0.52 | Val Loss: 0.61", () => {
  it("keeps training and validation as two series on one chart", () => {
    const r = run(["Train Loss: 0.52 | Val Loss: 0.61"]);
    expect(r.names).toEqual(["Train Loss", "Val Loss"]);
    expect(r.points("Train Loss")).toEqual([[0, 0.52]]);
    expect(r.points("Val Loss")).toEqual([[0, 0.61]]);
    expect(r.charts()).toEqual([
      { metric: "Loss", train: "Train Loss", val: "Val Loss", others: [] },
    ]);
  });

  it("reads the other spellings of the side word, with or without a colon", () => {
    const r = run(["Training loss 0.5, Validation loss 0.6", "TEST ACC = 0.91  train acc = 0.95"]);
    expect(r.names).toEqual(["Training loss", "Validation loss", "TEST ACC", "train acc"]);
    expect(r.charts().map((g) => [g.metric, g.train, g.val])).toEqual([
      ["loss", "Training loss", "Validation loss"],
      ["ACC", "train acc", "TEST ACC"],
    ]);
  });

  it("does not glue a side word onto something that is not a metric", () => {
    const r = run(["Test size: 0.2", "Train samples: 800"]);
    expect(r.names).toEqual(["size", "samples"]);
  });
});

describe("Epoch [1/10], Step [100/600]", () => {
  it("reads epoch 1 of 10 and step 100 of 600, and charts nothing", () => {
    const r = run(["Epoch [1/10], Step [100/600]"]);
    expect(r.m.epoch()).toEqual({ current: 1, total: 10 });
    expect(r.m.step()).toEqual({ current: 100, total: 600 });
    expect(r.m.progress()).toMatchObject({ current: 1, total: 10, fraction: 0.1, source: "epoch" });
    expect(r.names).toEqual([]);
    expect(r.charts()).toEqual([]);
  });

  it("puts a loss on that line at the step, counted over the whole run", () => {
    const r = run([
      "Epoch [1/10], Step [100/600], Loss: 2.2",
      "Epoch [1/10], Step [600/600], Loss: 1.9",
      "Epoch [2/10], Step [100/600], Loss: 1.7",
    ]);
    // Step restarts at 100 in epoch 2; the curve must not run backwards.
    expect(r.points("Loss")).toEqual([
      [100, 2.2],
      [600, 1.9],
      [700, 1.7],
    ]);
    expect(r.m.step()).toEqual({ current: 100, total: 600 });
    expect(r.m.xUnit()).toBe("step");
  });

  it("reads the same counters without brackets, and an epoch followed by a colon", () => {
    const plain = run(["Epoch 2/10 Step 300/600 loss: 0.4"]);
    expect(plain.m.epoch()).toEqual({ current: 2, total: 10 });
    expect(plain.m.step()).toEqual({ current: 300, total: 600 });
    const colon = run(["Epoch 3: loss=0.5"]);
    expect(colon.m.epoch()).toEqual({ current: 3, total: null });
    expect(colon.points("loss")).toEqual([[3, 0.5]]);
    expect(run(["epoch 12:30 loss: 0.5"]).m.epoch()).toBeNull();
  });
});

describe("Accuracy: 92.5%", () => {
  it("keeps the value as printed and marks the series as a percentage", () => {
    const r = run(["Accuracy: 92.5%"]);
    expect(r.m.series).toEqual([
      { name: "Accuracy", unit: "%", points: [{ step: 0, value: 92.5 }] },
    ]);
    expect(r.charts()).toEqual([
      { metric: "Accuracy", train: undefined, val: undefined, others: ["Accuracy"] },
    ]);
  });

  it("leaves a fraction without a unit, and a percentage that is not a metric alone", () => {
    const r = run(["acc: 0.925", "done: 45%", "progress 80%", "val_acc 91.2%"]);
    expect(r.m.series.map((s) => [s.name, s.unit])).toEqual([
      ["acc", undefined],
      ["val_acc", "%"],
    ]);
  });
});

describe("train_loss=0.1234 val_loss=0.2345", () => {
  it("reads both key=value pairs and pairs them on one chart", () => {
    const r = run(["train_loss=0.1234 val_loss=0.2345"]);
    expect(r.points("train_loss")).toEqual([[0, 0.1234]]);
    expect(r.points("val_loss")).toEqual([[0, 0.2345]]);
    expect(r.charts()).toEqual([
      { metric: "loss", train: "train_loss", val: "val_loss", others: [] },
    ]);
  });
});

describe("loss: 1.23e-04", () => {
  it("reads scientific notation", () => {
    const r = run(["loss: 1.23e-04", "lr=5E-5", "grad_norm: 1.5e+02"]);
    expect(r.points("loss")).toEqual([[0, 1.23e-4]]);
    expect(r.points("lr")).toEqual([[0, 5e-5]]);
    expect(r.points("grad_norm")).toEqual([[0, 150]]);
    expect(r.charts().map((g) => g.metric)).toEqual(["loss", "grad_norm", "lr"]);
  });
});

describe("Epoch [1/10] Train Loss: 0.52 | Val Loss: 0.61 | Accuracy: 92.5%", () => {
  const r = run([
    "Epoch [1/10] Train Loss: 0.52 | Val Loss: 0.61 | Accuracy: 92.5%",
    "Epoch [2/10] Train Loss: 0.42 | Val Loss: 0.55 | Accuracy: 93.1%",
    "Epoch [3/10] Train Loss: 0.35 | Val Loss: 0.53 | Accuracy: 94.0%",
  ]);

  it("keeps all three series at epochs 1, 2, 3", () => {
    expect(r.points("Train Loss")).toEqual([
      [1, 0.52],
      [2, 0.42],
      [3, 0.35],
    ]);
    expect(r.points("Val Loss")).toEqual([
      [1, 0.61],
      [2, 0.55],
      [3, 0.53],
    ]);
    expect(r.points("Accuracy")).toEqual([
      [1, 92.5],
      [2, 93.1],
      [3, 94],
    ]);
    expect(r.m.series.find((s) => s.name === "Accuracy")?.unit).toBe("%");
    expect(r.m.epoch()).toEqual({ current: 3, total: 10 });
    expect(r.m.xUnit()).toBe("epoch");
  });

  it("charts the losses as a train/val pair and the accuracy on its own", () => {
    // Three points each: these are curves, at the panel's real threshold.
    expect(r.charts(3)).toEqual([
      { metric: "Loss", train: "Train Loss", val: "Val Loss", others: [] },
      { metric: "Accuracy", train: undefined, val: undefined, others: ["Accuracy"] },
    ]);
  });
});

describe("lines that are not metrics", () => {
  it("does not let 'I did it 3 times' set the step", () => {
    const r = run(["I did it 3 times", "loss: 0.5"]);
    expect(r.m.step()).toBeNull();
    expect(r.m.xUnit()).toBe("sample");
    expect(r.points("loss")).toEqual([[0, 0.5]]);
    // With a separator it is the counter tqdm-style logs print.
    expect(run(["it=3 loss: 0.5"]).points("loss")).toEqual([[3, 0.5]]);
  });

  it("does not chart 'Error 404' or the last line of a traceback", () => {
    const r = run([
      "Error 404",
      "Error: 404",
      "errors: 0",
      "HTTP error 404: not found",
      "KeyError: 3",
      "requests.exceptions.HTTPError: 404",
      "urllib.error.HTTPError: 404",
      "DeprecationWarning: 2",
    ]);
    expect(r.names).toEqual([]);
    expect(r.charts()).toEqual([]);
  });

  it("still reads an error rate in a run that prints epochs, and affixed names always", () => {
    expect(run(["val_error: 0.12", "train_err 0.2"]).names).toEqual(["val_error", "train_err"]);
    const r = run(["epoch 1 error: 0.25", "epoch 2 error: 0.2"]);
    expect(r.points("error")).toEqual([
      [1, 0.25],
      [2, 0.2],
    ]);
  });

  it("charts neither value when one name appears twice on a line with different values", () => {
    const r = run(["loss: 0.52 (best loss: 0.41) acc: 0.9", "loss: 0.5 | loss: 0.5"]);
    expect(r.points("acc")).toEqual([[0, 0.9]]);
    // The second line repeats one value, which is not ambiguous.
    expect(r.points("loss")).toEqual([[0, 0.5]]);
  });

  it("lets a user pattern win over a pair of the same name", () => {
    const m = new MetricsModel({ patterns: [{ name: "loss", regex: String.raw`L=([\d.]+)` }] });
    m.feed("L=0.3 loss: 0.9\n");
    expect(m.series).toEqual([{ name: "loss", points: [{ step: 0, value: 0.3 }] }]);
  });
});

describe("nan and inf with a side word", () => {
  it("names the event after the same series the chart shows", () => {
    const r = run(["Epoch [4/10] Train Loss: nan | Val Loss: inf"]);
    expect(r.m.nonFinite()).toEqual([
      { name: "Train Loss", step: 4, kind: "nan" },
      { name: "Val Loss", step: 4, kind: "inf" },
    ]);
  });
});

describe("reset", () => {
  it("forgets units and the step counter", () => {
    const m = new MetricsModel();
    m.feed("Epoch [1/2], Step [5/9] Accuracy: 50%\n");
    m.reset();
    m.feed("Accuracy: 0.5\n");
    expect(m.step()).toBeNull();
    expect(m.series).toEqual([{ name: "Accuracy", points: [{ step: 0, value: 0.5 }] }]);
  });
});
