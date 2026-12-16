/**
 * The run panel's data: numeric series scraped from a spawn's output.
 *
 * Training scripts print things like `loss: 0.234`, `epoch 3/10`, and tqdm
 * bars. This model watches every chunk of stdout and stderr, turns those into
 * named series, a progress fraction, and an iteration rate. Users add their
 * own `{ name, regex }` patterns (one capture group for the number).
 *
 * Pure: no Tauri, no DOM. `feed()` accepts arbitrary chunks and buffers the
 * partial last line; `\r` counts as a line break so tqdm rewrites are seen.
 */
import { batch, createSignal } from "solid-js";
import { createStore, produce, unwrap } from "solid-js/store";

export interface Point {
  step: number;
  value: number;
}

/** Points one name needs before it counts as a curve and not a single value. */
export const CURVE_MIN_POINTS = 3;

/**
 * Whether anything is being plotted over time. `Total: 30` printed once is
 * parsed as a metric, but it is a result, not a training curve.
 */
export function hasCurve(series: ReadonlyArray<{ points: readonly unknown[] }>): boolean {
  return series.some((s) => s.points.length >= CURVE_MIN_POINTS);
}

/**
 * Units. A value is stored exactly as it was printed, never rescaled:
 * `Accuracy: 92.5%` is the point 92.5 on a series with `unit: "%"`, and
 * `acc: 0.925` is the point 0.925 on a series with no unit. Charts and
 * legends append the unit to every value they show (`formatValue(v, unit)`),
 * so a percentage stays a percentage from the printed line to the axis.
 */
export type Unit = "%";

export interface Series {
  name: string;
  points: Point[];
  /** Set when the values were printed with a percent sign. */
  unit?: Unit;
}

/**
 * A metric printed as `nan`, `inf` or `-inf`. Kept apart from the points so
 * charts are unaffected; the health check reads them.
 */
export interface NonFinite {
  name: string;
  step: number;
  kind: "nan" | "inf";
}

export interface Progress {
  current: number;
  total: number;
  /** 0..1 */
  fraction: number;
  etaSeconds: number | null;
  source: "tqdm" | "epoch";
}

/** Iterations per second and what an iteration is, for the run header. */
export interface Rate {
  perSecond: number;
  unit: "it" | "epoch" | "sample";
}

/** What the x axis of a series counts. */
export type XUnit = "step" | "epoch" | "sample";

export interface UserPattern {
  name: string;
  regex: string;
}

export interface PatternError {
  name: string;
  message: string;
}

export interface MetricsOptions {
  maxPoints?: number;
  maxSeries?: number;
  patterns?: UserPattern[];
  now?: () => number;
}

export const DEFAULT_MAX_POINTS = 2000;
export const DEFAULT_MAX_SERIES = 8;
/** Non-finite events kept; a loop printing `nan` forever must not grow the store. */
const MAX_NON_FINITE = 100;
const MAX_NAME = 24;

const NUMBER = String.raw`(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)`;
/**
 * What may follow a value: an optional percent sign (captured: it is the
 * unit), then no more of a word or number, no clock (`12:30`), no fraction,
 * and no dash (a date `2024-01-05`, a range `1-10`).
 */
const END = String.raw`(%?)(?![\w.%:/-])`;
/** Which data a value was measured on, written as its own word: `Train Loss`, `val acc`. */
const SIDE = String.raw`(?:train|training|val|valid|validation|dev|test)`;
/**
 * A name of `min + 1` to 24 chars of word, dot, slash, dash, optionally
 * led by a side word and a space. Single letters (`w=1.4`, `b=-0.1`) are
 * almost never metrics, so the `name: value` form asks for two characters.
 */
const nameOf = (min: number) =>
  String.raw`(?<![\w./-])((?:${SIDE}\s+)?[A-Za-z_][\w./-]{${min},${MAX_NAME - 1}})`;
/** `name: 1.23` / `name=1.23` / `Val Loss: 0.61` / `Accuracy: 92.5%`. */
const PAIR = new RegExp(String.raw`${nameOf(1)}\s*[:=]\s*${NUMBER}${END}`, "gi");
/** `train_loss 0.234`: space-separated, only for names that read as metrics. */
const SPACE_PAIR = new RegExp(String.raw`${nameOf(0)}\s+${NUMBER}${END}`, "gi");
const SIDE_AND_NAME = new RegExp(String.raw`^(${SIDE})\s+(.+)$`, "i");
/** One part of a name that reads as a metric: `loss`, `acc1`, `Loss` in `valLoss`. */
const METRIC_PART =
  /^(?:loss(?:es)?|acc(?:uracy)?|lr|err(?:ors?)?|scores?|f1|auc|ppl|perplexity|rewards?|mse|mae|rmse|bleu|iou|dice|map)\d*$/i;

/**
 * True when a whole part of the name (split at `_ . / -`, spaces and
 * camelCase) is a metric word, so `val_loss`, `valLoss` and `Val Loss` count
 * but `apples`, `previous` and `already` (which merely contain `ppl`, `iou`,
 * `lr`) do not.
 */
export function isMetricName(name: string): boolean {
  if (METRIC_PART.test(name)) return true;
  return name.split(/[_./\s-]|(?<=[a-z])(?=[A-Z])/).some((part) => METRIC_PART.test(part));
}

/**
 * The series name for a matched name. `Train Loss` keeps its side word (one
 * space), so it pairs with `Val Loss` on one chart; a side word in front of
 * something that is not a metric (`Test size: 0.2`) is ordinary prose and is
 * dropped, leaving `size`.
 */
function seriesName(matched: string): string {
  const m = SIDE_AND_NAME.exec(matched);
  if (!m || m[1] === undefined || m[2] === undefined) return matched;
  return isMetricName(m[2]) ? `${m[1]} ${m[2]}` : m[2];
}

/** `KeyError: 3`, `urllib.error.HTTPError: 404`: the last line of a traceback, never a metric. */
const EXCEPTION_NAME = /(?:^|\.)[A-Z]\w*(?:Error|Exception|Warning)$/;
/**
 * `Error 404`, `errors: 0`: the bare word is a message far more often than an
 * error rate, so it is only read as a metric once the run has printed an
 * epoch or a step. `val_error` and `train_err` always count.
 */
const BARE_ERROR = /^(?:err|errors?)$/i;

/**
 * `loss: nan`, `loss=inf`, `val_loss -inf`. The separator is captured so the
 * space-separated form can be held to metric-like names, as SPACE_PAIR is.
 */
const NON_FINITE = new RegExp(
  String.raw`${nameOf(1)}(\s*[:=]\s*|\s+)(-?(?:nan|inf|infinity))(?![\w.])`,
  "gi",
);
/** Names that are counters, not metrics. */
const COUNTERS = new Set([
  "step",
  "steps",
  "iter",
  "iters",
  "it",
  "iteration",
  "global_step",
  "epoch",
  "epochs",
  "batch",
]);
/** `3`, `3/10`, `3 of 10`. */
const COUNT = String.raw`(\d+)(?:\s*(?:\/|of)\s*(\d+))?`;
/** The same inside brackets, as PyTorch tutorials print it: `[100/600]`. */
const BRACKETED = String.raw`[\[(]\s*${COUNT}\s*[\])]`;
/**
 * `step 120`, `iter=7`, `Step [100/600]`, `step 100/600`. A bare `it` needs
 * a separator (`it=3`), so "I did it 3 times" is not a step.
 * Groups: 1-2 bracketed count and total, 3-4 plain count and total.
 */
const STEP = new RegExp(
  String.raw`(?<![\w./-])(?:(?:step|iter|iteration|global_step)\s*[:=]?\s*|it\s*[:=]\s*)(?:${BRACKETED}|${COUNT}(?![\w.%:/]))`,
  "i",
);
/**
 * `epoch 3`, `Epoch 3/10`, `epoch: 4 of 10`, `Epoch [1/10]`, `Epoch 3: ...`.
 * A colon may follow unless it starts a clock (`12:30`). Groups as in STEP.
 */
const EPOCH = new RegExp(
  String.raw`(?<![\w./-])epochs?\s*[:=]?\s*(?:${BRACKETED}|${COUNT}(?![\w.%/]|:\d))`,
  "i",
);

/** The count and optional total of a STEP or EPOCH match, whichever form matched. */
function countOf(m: RegExpExecArray | null): { current: number; total: number | null } | null {
  const current = m?.[1] ?? m?.[3];
  if (current === undefined) return null;
  const total = m?.[1] !== undefined ? m[2] : m?.[4];
  return { current: Number(current), total: total !== undefined ? Number(total) : null };
}
/** tqdm: `45%|████| 45/100 [00:03<00:04, 12.3it/s]` (the bar may be empty). */
const TQDM = /(\d+)%\|[^|\n]*\|\s*(\d+)\/(\d+)\s*\[([\d:]+)<([\d:?]+),\s*([\d.]+)\s*(it\/s|s\/it)/;
/** tqdm without a total: `45it [00:03, 12.3it/s]`. */
const TQDM_OPEN = /(\d+)it\s*\[[\d:]+,\s*([\d.]+)\s*(it\/s|s\/it)/;

export function parseClock(text: string): number | null {
  if (text === "?") return null;
  const parts = text.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

interface Compiled {
  name: string;
  regex: RegExp;
}

export class MetricsModel {
  readonly series: Series[];
  private readonly setSeries;
  private readonly progressSignal = createSignal<Progress | null>(null);
  private readonly rateSignal = createSignal<Rate | null>(null);
  private readonly xUnitSignal = createSignal<XUnit>("sample");
  private readonly epochSignal = createSignal<{ current: number; total: number | null } | null>(
    null,
  );
  private readonly stepSignal = createSignal<{ current: number; total: number | null } | null>(
    null,
  );
  private readonly errorsSignal = createSignal<readonly PatternError[]>([]);
  private readonly nonFiniteSignal = createSignal<readonly NonFinite[]>([]);
  private readonly maxPoints: number;
  private readonly maxSeries: number;
  private readonly now: () => number;
  private compiled: Compiled[] = [];
  private buffer = "";
  private lastStep: number | null = null;
  private lastEpoch: number | null = null;
  /** The first epoch number printed (0 or 1 usually), the base for a run-wide step. */
  private firstEpoch: number | null = null;
  /** Names printed with a percent sign, so their series get `unit: "%"`. */
  private percentNames = new Set<string>();
  /** (time, count) samples for a rate estimate when tqdm is absent. */
  private stepSamples: Array<[number, number]> = [];
  private epochSamples: Array<[number, number]> = [];
  private recordSamples: Array<[number, number]> = [];
  private recordCount = 0;
  private tqdmRate: Rate | null = null;

  constructor(options: MetricsOptions = {}) {
    const [series, setSeries] = createStore<Series[]>([]);
    this.series = series;
    this.setSeries = setSeries;
    this.maxPoints = options.maxPoints ?? DEFAULT_MAX_POINTS;
    this.maxSeries = options.maxSeries ?? DEFAULT_MAX_SERIES;
    this.now = options.now ?? (() => Date.now());
    this.setPatterns(options.patterns ?? []);
  }

  get progress() {
    return this.progressSignal[0];
  }
  get rate() {
    return this.rateSignal[0];
  }
  get epoch() {
    return this.epochSignal[0];
  }
  /** The step as printed, with its total when one was given: `Step [100/600]`. */
  get step() {
    return this.stepSignal[0];
  }
  get xUnit() {
    return this.xUnitSignal[0];
  }
  get patternErrors() {
    return this.errorsSignal[0];
  }
  /** Metrics that printed as `nan` or `inf`, in order, never charted. */
  get nonFinite() {
    return this.nonFiniteSignal[0];
  }

  /** Replace user patterns. Bad regexes are reported, never thrown. */
  setPatterns(patterns: UserPattern[]): void {
    const errors: PatternError[] = [];
    this.compiled = [];
    for (const p of patterns) {
      try {
        const regex = new RegExp(p.regex);
        if (!p.name.trim()) errors.push({ name: p.name, message: "pattern needs a name" });
        else this.compiled.push({ name: p.name.slice(0, MAX_NAME), regex });
      } catch (err) {
        errors.push({ name: p.name, message: err instanceof Error ? err.message : String(err) });
      }
    }
    this.errorsSignal[1](errors);
  }

  reset(): void {
    this.buffer = "";
    this.lastStep = null;
    this.lastEpoch = null;
    this.firstEpoch = null;
    this.percentNames = new Set();
    this.stepSamples = [];
    this.epochSamples = [];
    this.recordSamples = [];
    this.recordCount = 0;
    this.tqdmRate = null;
    this.setSeries([]);
    this.nonFiniteSignal[1]([]);
    this.progressSignal[1](null);
    this.rateSignal[1](null);
    this.epochSignal[1](null);
    this.stepSignal[1](null);
    this.xUnitSignal[1]("sample");
  }

  feed(text: string): void {
    this.buffer += text;
    const lines = this.buffer.split(/\r\n|\n|\r/);
    this.buffer = lines.pop() ?? "";
    // One update per chunk, not per line: a chunk of a fast loop holds
    // hundreds of lines, and every update re-lays out every chart.
    batch(() => {
      for (const line of lines) if (line.length > 0) this.line(line);
    });
  }

  /** Parse what is left in the buffer (call at exit). */
  flush(): void {
    const rest = this.buffer;
    this.buffer = "";
    if (rest.length > 0) this.line(rest);
  }

  private line(line: string): void {
    this.scanProgress(line);
    const x = this.scanCounters(line);
    const values = new Map<string, number>();
    // Names a user pattern set (they win) or that were printed twice on this
    // line with different values (ambiguous, so neither is charted).
    const settled = new Set<string>();
    for (const c of this.compiled) {
      const m = c.regex.exec(line);
      const n = m?.[1] !== undefined ? Number(m[1]) : NaN;
      if (Number.isFinite(n)) {
        values.set(c.name, n);
        settled.add(c.name);
      }
    }
    for (const m of line.matchAll(PAIR)) this.collect(values, settled, m, false);
    for (const m of line.matchAll(SPACE_PAIR)) this.collect(values, settled, m, true);
    if (values.size > 0) this.record(values, x);
    this.scanNonFinite(line, x);
  }

  /** `loss: nan` is an event, not a point: charts ignore it, health reads it. */
  private scanNonFinite(line: string, explicitStep: number | null): void {
    if (this.nonFinite().length >= MAX_NON_FINITE) return;
    const found: NonFinite[] = [];
    for (const m of line.matchAll(NON_FINITE)) {
      const sep = m[2];
      const raw = m[3];
      if (m[1] === undefined || sep === undefined || raw === undefined) continue;
      const name = seriesName(m[1].replace(/\s+/g, " "));
      if (!/[:=]/.test(sep) && !isMetricName(name)) continue;
      if (COUNTERS.has(name.toLowerCase())) continue;
      const kind = /nan/i.test(raw) ? "nan" : "inf";
      const s = this.series.find((entry) => entry.name === name);
      const counter = this.lastStep ?? this.lastEpoch;
      const step = explicitStep ?? counter ?? s?.points.length ?? 0;
      found.push({ name, step, kind });
    }
    if (found.length > 0) this.nonFiniteSignal[1]((prev) => [...prev, ...found]);
  }

  /**
   * Take one `name value` match into this line's values, or leave it out:
   * when in doubt nothing is charted, because a wrong curve misleads more
   * than a missing one.
   */
  private collect(
    values: Map<string, number>,
    settled: Set<string>,
    match: RegExpMatchArray,
    spaced: boolean,
  ): void {
    const [, matched, raw, percent] = match;
    if (matched === undefined || raw === undefined) return;
    const name = seriesName(matched.replace(/\s+/g, " "));
    const metricLike = isMetricName(name);
    // The space-separated form and a trailing `%` are both too common in
    // prose (`seed 42`, `done: 45%`) to trust on any name.
    if ((spaced || percent === "%") && !metricLike) return;
    if (COUNTERS.has(name.toLowerCase()) || EXCEPTION_NAME.test(name)) return;
    if (BARE_ERROR.test(name) && this.lastStep === null && this.lastEpoch === null) return;
    const n = Number(raw);
    if (!Number.isFinite(n) || settled.has(name)) return;
    const seen = values.get(name);
    if (seen !== undefined) {
      if (seen !== n) {
        values.delete(name);
        settled.add(name);
      }
      return;
    }
    values.set(name, n);
    if (percent === "%") this.percentNames.add(name);
  }

  private record(values: Map<string, number>, explicitStep: number | null): void {
    this.recordCount += 1;
    this.recordSamples.push([this.now(), this.recordCount]);
    if (this.recordSamples.length > 20) this.recordSamples.shift();
    this.updateRate();
    // Update each series by index. A produce() over the whole list costs time
    // proportional to every point already stored, on every printed line.
    for (const [name, value] of values) {
      let index = this.series.findIndex((entry) => entry.name === name);
      if (index === -1) {
        if (this.series.length >= this.maxSeries) continue;
        index = this.series.length;
        this.setSeries(
          index,
          this.percentNames.has(name) ? { name, points: [], unit: "%" } : { name, points: [] },
        );
      }
      const current = this.series[index];
      if (!current) continue;
      const step = explicitStep ?? this.impliedX(current);
      this.setSeries(
        index,
        produce((s) => {
          s.points.push({ step, value });
          if (s.points.length > this.maxPoints) {
            const last = s.points[s.points.length - 1];
            s.points = s.points.filter((_, i) => i % 2 === 0);
            if (last && s.points[s.points.length - 1] !== last) s.points.push(last);
          }
        }),
      );
    }
  }

  private scanProgress(line: string): void {
    const bar = TQDM.exec(line);
    if (bar?.[2] !== undefined && bar[3] !== undefined && bar[6] !== undefined) {
      const current = Number(bar[2]);
      const total = Number(bar[3]);
      this.tqdmRate = rateOf(bar[6], bar[7]);
      if (this.tqdmRate) this.rateSignal[1](this.tqdmRate);
      this.progressSignal[1]({
        current,
        total,
        fraction: total > 0 ? Math.min(1, current / total) : 0,
        etaSeconds: parseClock(bar[5] ?? "?"),
        source: "tqdm",
      });
      return;
    }
    const open = TQDM_OPEN.exec(line);
    if (open?.[2] !== undefined) {
      this.tqdmRate = rateOf(open[2], open[3]);
      if (this.tqdmRate) this.rateSignal[1](this.tqdmRate);
    }
  }

  /**
   * Read the epoch and step counters on a line. Returns the x value the
   * line's metrics belong at when it names a step, else null.
   */
  private scanCounters(line: string): number | null {
    const epoch = countOf(EPOCH.exec(line));
    if (epoch) {
      const { current, total } = epoch;
      this.epochSignal[1]({ current, total });
      this.firstEpoch ??= current;
      if (this.lastEpoch !== current) {
        this.lastEpoch = current;
        this.epochSamples.push([this.now(), current]);
        if (this.epochSamples.length > 20) this.epochSamples.shift();
      }
      if (this.xUnit() === "sample") this.xUnitSignal[1]("epoch");
      if (total !== null && total > 0 && this.progress()?.source !== "tqdm") {
        this.progressSignal[1]({
          current,
          total,
          fraction: Math.min(1, current / total),
          etaSeconds: null,
          source: "epoch",
        });
      }
    }
    let x: number | null = null;
    const step = countOf(STEP.exec(line));
    if (step) {
      this.stepSignal[1](step);
      x = this.runStep(step.current, step.total);
      if (this.lastStep !== x) {
        this.lastStep = x;
        this.stepSamples.push([this.now(), x]);
        if (this.stepSamples.length > 20) this.stepSamples.shift();
      }
      this.xUnitSignal[1]("step");
    }
    this.updateRate();
    return x;
  }

  /**
   * `Epoch [2/10], Step [100/600]` restarts its step count every epoch, so
   * plotting 100 again would draw the curve backwards. With a total and an
   * epoch, the x value is the step counted over the whole run: 700 here.
   */
  private runStep(step: number, total: number | null): number {
    if (total === null || total <= 0 || step > total) return step;
    if (this.lastEpoch === null || this.firstEpoch === null) return step;
    return Math.max(0, this.lastEpoch - this.firstEpoch) * total + step;
  }

  /**
   * The x value for a metric that came without an explicit step: the last
   * step or epoch seen, unless this series already has a point there (several
   * lines per step), else the sample index.
   */
  private impliedX(s: Series): number {
    const counter = this.lastStep ?? this.lastEpoch;
    // The raw array: scanning 2000 points through the store proxy per line is slow.
    const points = unwrap(s).points;
    if (counter !== null && !points.some((p) => p.step === counter)) return counter;
    return points.length;
  }

  /** tqdm beats step counters, which beat epochs, which beat sample cadence. */
  private updateRate(): void {
    if (this.tqdmRate !== null) return;
    const rate =
      rateFrom(this.stepSamples, "it") ??
      rateFrom(this.epochSamples, "epoch") ??
      rateFrom(this.recordSamples, "sample");
    this.rateSignal[1](rate);
  }
}

/** Δcount / Δtime over a window of (ms, count) samples. */
function rateFrom(samples: Array<[number, number]>, unit: Rate["unit"]): Rate | null {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || first === last) return null;
  const dt = (last[0] - first[0]) / 1000;
  const dcount = last[1] - first[1];
  return dt > 0 && dcount > 0 ? { perSecond: dcount / dt, unit } : null;
}

function rateOf(value: string, unit: string | undefined): Rate | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return { perSecond: unit === "s/it" ? 1 / n : n, unit: "it" };
}
