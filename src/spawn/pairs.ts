/**
 * Group metric series into charts. A train series and a val series of the
 * same metric share one chart so overfitting reads as a widening gap; every
 * other series gets a chart of its own.
 *
 * Pure, so the run panel and tests can call it on any Series[].
 */
import type { Series } from "./metrics";

export interface ChartGroup {
  /** The metric name with any train/val affix removed. */
  metric: string;
  train?: Series;
  val?: Series;
  /** Series in this group that are neither train nor val (unpaired ones). */
  others: Series[];
}

type Side = "train" | "val";

// A space counts as a separator too: `Train Loss: 0.52 | Val Loss: 0.61`
// is parsed into the series "Train Loss" and "Val Loss".
const TRAIN_PREFIX = /^(?:train|training|tr)[_/.\s-]+/i;
const VAL_PREFIX = /^(?:val|valid|validation|dev|test)[_/.\s-]+/i;
const TRAIN_SUFFIX = /[_/.\s-]+(?:train|training|tr)$/i;
const VAL_SUFFIX = /[_/.\s-]+(?:val|valid|validation|dev|test)$/i;

/** Which side a name belongs to and the metric left once the affix is gone. */
export function classify(name: string): { side: Side | null; metric: string } {
  if (TRAIN_PREFIX.test(name)) return { side: "train", metric: name.replace(TRAIN_PREFIX, "") };
  if (VAL_PREFIX.test(name)) return { side: "val", metric: name.replace(VAL_PREFIX, "") };
  if (TRAIN_SUFFIX.test(name)) return { side: "train", metric: name.replace(TRAIN_SUFFIX, "") };
  if (VAL_SUFFIX.test(name)) return { side: "val", metric: name.replace(VAL_SUFFIX, "") };
  return { side: null, metric: name };
}

/** The words of a name: split at `_ . / -`, spaces and camelCase, lower-cased. */
export function nameParts(name: string): string[] {
  return name
    .split(/[_./\s-]+|(?<=[a-z])(?=[A-Z])/)
    .filter((part) => part.length > 0)
    .map((part) => part.toLowerCase());
}

/** Words that qualify a metric without changing what it measures: `loss_avg`, `error_rate`. */
const QUALIFIER = /^(?:avg|average|mean|ema|smooth|smoothed|epoch|step|batch|rate|total|final)$/;
const LOWER_WORD = /^(?:loss|nll|cost|err|error|mse|mae|rmse|perplexity|ppl|wer|cer)\d*$/;
const HIGHER_WORD =
  /^(?:acc|accuracy|precision|recall|f1|auc|iou|dice|map|score|reward|bleu|r2|top\d+)\d*$/;
const BOUNDED_WORD = /^(?:acc|accuracy|precision|recall|f1|auc|iou|dice|map|top\d+)\d*$/;

/**
 * The word that says what a series measures: the last part of its name once
 * the train/val affix and trailing qualifiers are gone. `val_loss` → `loss`,
 * `f1_score` → `score`, `loss_avg` → `loss`, but `error_count` → `count`,
 * `account` → `account` and `mapping` → `mapping`. Tests on this word, not on
 * a substring, keep unrelated names from being read as metrics.
 */
export function metricWordOf(name: string): string {
  const metric = classify(name).metric;
  // `mAP` is one word, not `m` + `AP`.
  const whole = metric.toLowerCase();
  if (LOWER_WORD.test(whole) || HIGHER_WORD.test(whole)) return whole;
  const parts = nameParts(metric);
  while (parts.length > 1 && QUALIFIER.test(parts[parts.length - 1] ?? "")) parts.pop();
  return parts[parts.length - 1] ?? "";
}

/** Whether a smaller or a larger value is better, or null when the name does not say. */
export function betterDirection(name: string): "lower" | "higher" | null {
  const word = metricWordOf(name);
  if (LOWER_WORD.test(word)) return "lower";
  if (HIGHER_WORD.test(word)) return "higher";
  return null;
}

/** Metrics that are a share of something: 0 to 1, or 0% to 100%. */
export function isShareMetric(name: string): boolean {
  const metric = classify(name).metric;
  if (BOUNDED_WORD.test(metric.toLowerCase())) return true;
  const parts = nameParts(metric);
  while (parts.length > 1 && QUALIFIER.test(parts[parts.length - 1] ?? "")) parts.pop();
  const last = parts[parts.length - 1] ?? "";
  if (BOUNDED_WORD.test(last)) return true;
  // `f1_score`, `accuracy_score`: bounded by the word before `score`.
  return last === "score" && BOUNDED_WORD.test(parts[parts.length - 2] ?? "");
}

/** Only decides which chart comes first, so a loose match is harmless here. */
const LOSS_LIKE = /loss|nll|cost|error|err$/i;

function groupRank(group: ChartGroup): number {
  return LOSS_LIKE.test(group.metric) ? 0 : 1;
}

/**
 * Pair `loss` with `val_loss`, `train/acc` with `val/acc`, and so on. A bare
 * name (no affix) counts as the train side when a val side of that metric
 * exists; otherwise it stands alone. Loss-like groups come first, then the
 * rest alphabetically, so the chart people look at most is at the top.
 */
export function groupSeries(series: readonly Series[]): ChartGroup[] {
  const groups = new Map<string, ChartGroup>();
  const bare: Series[] = [];

  const groupFor = (metric: string): ChartGroup => {
    const key = metric.toLowerCase();
    let g = groups.get(key);
    if (!g) {
      g = { metric, others: [] };
      groups.set(key, g);
    }
    return g;
  };

  for (const s of series) {
    const { side, metric } = classify(s.name);
    if (side === null) {
      bare.push(s);
      continue;
    }
    const g = groupFor(metric);
    if (g[side]) g.others.push(s);
    else g[side] = s;
  }

  for (const s of bare) {
    const existing = groups.get(s.name.toLowerCase());
    if (existing && !existing.train && existing.val) existing.train = s;
    else {
      const g = groupFor(s.name);
      if (g.train || g.val) g.others.push(s);
      else g.others.push(s);
    }
  }

  return [...groups.values()].sort((a, b) => {
    const rank = groupRank(a) - groupRank(b);
    return rank !== 0 ? rank : a.metric.localeCompare(b.metric);
  });
}

/**
 * `next` with each group replaced by its equal in `prev` (same metric, same
 * series objects). Grouping runs on every printed point and builds new
 * objects; a keyed list of charts must see the same object for an unchanged
 * group, or it rebuilds every chart, losing its axis mode and hover, on
 * every line the script prints.
 */
export function reuseGroups(prev: readonly ChartGroup[], next: ChartGroup[]): ChartGroup[] {
  return next.map((g) => {
    const old = prev.find((p) => p.metric === g.metric);
    const same =
      old !== undefined &&
      old.train === g.train &&
      old.val === g.val &&
      old.others.length === g.others.length &&
      old.others.every((s, i) => s === g.others[i]);
    return same ? old : g;
  });
}

/** Every series a group draws, train first, then val, then the rest. */
export function groupLines(group: ChartGroup): Series[] {
  const out: Series[] = [];
  if (group.train) out.push(group.train);
  if (group.val) out.push(group.val);
  return out.concat(group.others);
}
