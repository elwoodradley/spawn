/**
 * The words for the training notes. Every message must make sense to someone
 * in their first ML course without a search, and has two parts kept apart:
 *
 * 1. What the curve did and where. This is read off the printed numbers.
 * 2. What that can mean, always worded as a possibility ("This can
 *    indicate...", "may"). SPAWN sees numbers, not the model, so it never
 *    states a cause as fact.
 *
 * A low point on a curve is only that. Nothing here says or implies that a
 * model was saved there. Terms from one library (`requires_grad`) are left
 * out or said in plain words.
 */
import type { Unit, XUnit } from "./metrics";
import { classify, metricWordOf } from "./pairs";

export type Confidence = "likely" | "possible";

/** "Training loss", "Validation accuracy", "Loss", "Validation f1". */
export function describeSeries(name: string): string {
  const { side, metric } = classify(name);
  const word = /^(loss|nll|cost)$/i.test(metric)
    ? "loss"
    : /^(acc|accuracy)$/i.test(metric) || /[_/.-](acc|accuracy)$/i.test(metric)
      ? "accuracy"
      : metric;
  const prefix = side === "train" ? "Training " : side === "val" ? "Validation " : "";
  const text = `${prefix}${word}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The same, for a chart's metric rather than one series: "loss", "accuracy". */
export function metricWord(metric: string): string {
  return describeSeries(metric).toLowerCase();
}

export function at(unit: XUnit, step: number): string {
  return `at ${unit} ${step}`;
}

export function span(unit: XUnit, count: number): string {
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** Three significant digits, no exponent noise for ordinary losses. */
export function fmt(value: number): string {
  if (!Number.isFinite(value)) return "–";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  if (abs >= 100) return value.toFixed(0);
  if (abs >= 1e-3) return String(Number(value.toPrecision(3)));
  return value.toExponential(1);
}

/**
 * `since` is how many epochs or steps have passed since the lowest point.
 * "Likely" states the rise; "possible" says it may be one. The explanation
 * is a possibility either way.
 */
export function overfittingMessage(
  metric: string,
  unit: XUnit,
  bestStep: number,
  confidence: Confidence,
  since = 0,
): string {
  const m = metricWord(metric);
  const rise =
    confidence === "likely"
      ? since > 0
        ? `has risen over the ${span(unit, since)} since`
        : "has risen since"
      : "may have started rising since";
  return (
    `Validation ${m} was lowest ${at(unit, bestStep)} and ${rise}, while training ${m} kept falling. ` +
    `This can indicate overfitting: the model keeps fitting the training data more closely without getting better on data it has not seen.`
  );
}

const LOSS_WORD = /^(?:loss|losses|nll|cost)\d*$/;

export function nonFiniteMessage(
  name: string,
  kind: "nan" | "inf",
  unit: XUnit,
  step: number,
): string {
  const what = kind === "nan" ? "NaN (not a number)" : "infinite";
  const who = describeSeries(name);
  const why = LOSS_WORD.test(metricWordOf(name))
    ? "This can happen when the learning rate is too high, or when the code divides by zero or takes the log of zero."
    : "Possible causes are a division by zero or NaN values in the data.";
  return `${who} became ${what} ${at(unit, step)}. ${why}`;
}

export function explodingMessage(
  name: string,
  unit: XUnit,
  step: number,
  from: number,
  to: number,
): string {
  const who = describeSeries(name);
  const factor = from > 0 ? Math.round(to / from) : 0;
  return (
    `${who} rose from ${fmt(from)} to ${fmt(to)} starting ${at(unit, step)}` +
    `${factor > 0 ? ` (${factor}× its lowest value)` : ""}. This can happen when the learning rate is too high.`
  );
}

/** `within` is the largest relative change the check allows, as a fraction (0.01 is 1%). */
export function stalledMessage(
  name: string,
  unit: XUnit,
  count: number,
  from: number,
  to: number,
  within: number,
): string {
  const who = describeSeries(name);
  return (
    `${who} has changed by less than ${fmt(within * 100)}% over the last ${span(unit, count)} (${fmt(from)} → ${fmt(to)}). ` +
    `The model may have finished learning (converged); if the value is still high, the learning rate may be too small.`
  );
}

export function flatMessage(name: string, value: number, unit: XUnit, count: number): string {
  const who = describeSeries(name);
  return (
    `${who} has stayed at exactly ${fmt(value)} for ${span(unit, count)}. ` +
    `This can mean the model's weights are not being updated: for example the optimizer step is not called in the loop, or the weights are frozen (excluded from training).`
  );
}

/**
 * `points` is the distance in percentage points: for values printed as
 * fractions that is 100 × the difference, for percentages the difference.
 */
export function gapMessage(
  metric: string,
  train: number,
  val: number,
  points: number,
  unit?: Unit,
): string {
  const m = metricWord(metric);
  const shown = (value: number) => `${fmt(value)}${unit ?? ""}`;
  const apart = `${fmt(Math.round(points * 10) / 10)} percentage point${Math.round(points * 10) === 10 ? "" : "s"} apart`;
  return (
    `Training ${m} is ${shown(train)} and validation ${m} is ${shown(val)}, ${apart}. ` +
    `This can indicate overfitting, or a validation set that differs from the training data.`
  );
}
