/**
 * What the Interactive Console (the persistent kernel, internally "pool") can say to the frontend, and what the
 * frontend can ask. This is SPAWN's own display schema, independent of how
 * the kernel is transported: every rich renderer consumes these payloads and
 * nothing else, so the kernel implementation can change underneath.
 *
 * Sizes are bounded at the source: tables come in pages, arrays come with a
 * small 2D preview for the heatmap, figures are already rasterised or SVG.
 */

export interface ColumnInfo {
  name: string;
  dtype: string;
  /** Null when the table is so wide that this column was not summarised. */
  nulls: number | null;
  /** Numeric columns only, and only the first columns of a very wide table. */
  stats: { min: number; max: number; mean: number; std: number } | null;
}

export type Cell = string | number | boolean | null;

/** One thing the dataset check noticed, worded for a first ML course. */
export interface DatasetFinding {
  /** Stable id: missing, numeric_text, imbalance, leakage, scale, duplicates, constant, id_column. */
  id: string;
  severity: "warn" | "info";
  title: string;
  detail: string;
  /** The column it is about, when it is about one. */
  column: string | null;
}

export interface DatasetColumn {
  name: string;
  dtype: string;
  missing: number;
  /** Distinct non-missing values; null when the check ran out of time. */
  unique: number | null;
}

/**
 * The column the dataset check treated as the target, and on whose word.
 * `name` and `last` are guesses (from the column's name, or a last column
 * with few distinct values); `chosen` is the student's pick; `off` means the
 * student said there is none; `missing` that the chosen column is not there;
 * `none` that nothing looked like a target.
 */
export interface DatasetTarget {
  name: string | null;
  how: "name" | "last" | "chosen" | "off" | "missing" | "none";
  /** The reason in words, for the guesses and for `missing`. */
  why: string | null;
}

/** A target for `datasetHealth`: a column name, false for none, null to guess. */
export type TargetChoice = string | false | null;

/** When and after what a dataset report was made. */
export interface DatasetChecked {
  /** Milliseconds since the epoch. */
  at: number;
  file: string | null;
  line: number;
  scope: ExecRequest["scope"];
}

/** The dataset check's report on a DataFrame or 2-D array. */
export interface DatasetHealth {
  kind: "dataframe" | "array";
  rows: number;
  cols: number;
  /** Rows actually examined (the first 50 000 of a big frame). */
  sampled: number;
  /** Some checks were skipped to stay within the time budget. */
  partial: boolean;
  findings: DatasetFinding[];
  columns: DatasetColumn[];
  /** What the class balance and leakage checks were judged against. */
  target?: DatasetTarget;
}

/** One page of a DataFrame-like value. */
export interface TablePayload {
  kind: "table";
  /** Stable id so the frontend can request more rows. */
  ref: string;
  source: "pandas" | "polars" | "other";
  shape: [number, number];
  /** At most the first 200 columns; `notes` says when some were left out. */
  columns: ColumnInfo[];
  /** The rows' own labels (a pandas index), not their positions. */
  index: Cell[];
  rows: Cell[][];
  rowStart: number;
  /** What was left out or cut to keep a big table bounded, in words. */
  notes?: string[];
  /** The same counts read as a confusion matrix: only shown if the student asks. */
  asMatrix?: MatrixPayload;
}

/** An array or tensor summary with a downsampled 2D preview. */
export interface ArrayPayload {
  kind: "array";
  library: "numpy" | "torch" | "jax" | "other";
  shape: number[];
  dtype: string;
  device: string | null;
  requiresGrad: boolean | null;
  stats: { min: number; max: number; mean: number; std: number; nans: number } | null;
  /** Up to 32x32 values sampled from the first two significant axes. */
  preview: number[][];
  /** Which axes the preview slices, for the label. */
  previewAxes: [number, number] | null;
  /** The same numbers read as a confusion matrix: only shown if the student asks. */
  asMatrix?: MatrixPayload;
  /** Set when the shape could be images: `viewAs(ref, "images")` draws them. */
  imagesRef?: string | null;
}

/**
 * A square non-negative integer matrix read as a confusion matrix. Rows are
 * the true class, columns the predicted one. `samples` says the console found
 * the label vectors it came from, so `matrixCells` can list the samples per cell.
 */
export interface MatrixPayload {
  kind: "matrix";
  role: "confusion";
  ref: string;
  labels: string[] | null;
  values: number[][];
  rowTotals: number[];
  colTotals: number[];
  perClass: {
    precision: number | null;
    recall: number | null;
    f1: number | null;
    support: number;
  }[];
  samples: boolean;
  /** Why the console chose this view by itself, as a clause after "because". */
  because?: string;
  /** The plain view of the same value, one click away. */
  neutral?: ArrayPayload | TablePayload;
}

/** A batch of images, as small PNG thumbnails. */
export interface ImagesPayload {
  kind: "images";
  library: "numpy" | "torch" | "jax" | "other";
  count: number;
  shape: number[];
  layout: "NCHW" | "NHWC" | "CHW" | "HWC" | "NHW";
  dtype: string;
  /** Base64 PNGs, at most 64. */
  thumbs: string[];
  /** [width, height] of each thumbnail in pixels. */
  thumbSize: [number, number];
  valueRange: [number, number] | null;
  /** True when values were rescaled per image to fit 0..255. */
  normalized: boolean;
  /** Why the console chose this view by itself, as a clause after "because". */
  because?: string;
  /** The plain array, one click away. */
  neutral?: ArrayPayload;
}

/**
 * A page of a table shown earlier. `status` is "ok" or says why there is
 * nothing to read: the table was deleted ("gone"), pushed out by newer ones
 * ("evicted"), belongs to a console that has since restarted ("restarted"),
 * no console is running ("stopped"), or the request itself failed ("failed").
 */
export interface TablePage {
  status: "ok" | "gone" | "evicted" | "restarted" | "stopped" | "failed";
  /** The reason in words, when there is one. */
  message: string | null;
  rows: Cell[][];
  /** The rows' own labels, in step with `rows`. */
  index: Cell[];
  rowStart: number;
  /** Rows the table has now. */
  total: number;
  /** True when a sort was asked for and the page comes from the whole table sorted. */
  sorted: boolean;
  notes: string[];
}

/** Sort a table page request by one column (its position), across every row. */
export interface TableSort {
  column: number;
  descending: boolean;
}

/** What `viewAs` answers: the payload to draw, or why it cannot be drawn. */
export type ViewReply =
  | { status: "ok"; payload: DisplayPayload }
  | { status: "gone" | "evicted" | "restarted" | "stopped" | "failed" | "error"; message: string };

export type DisplayPayload =
  /** The repr of a bare expression, or explicit text output. */
  | { kind: "text"; text: string }
  /** A rendered figure. `data` is base64 for png, raw markup for svg. */
  | {
      kind: "figure";
      format: "png" | "svg";
      data: string;
      width: number;
      height: number;
      title: string | null;
    }
  | TablePayload
  | ArrayPayload
  | MatrixPayload
  | ImagesPayload
  /** Trusted HTML from a library's `_repr_html_`, rendered sandboxed. */
  | { kind: "html"; html: string }
  /** The dataset check's report on a variable, appended after the exec that created it. */
  | { kind: "dataset"; name: string; health: DatasetHealth; checked?: DatasetChecked }
  /** A traceback from the Interactive Console; frames link like errors in the output. */
  | { kind: "error"; type: string; message: string; traceback: string };

/** Something a run in the Interactive Console produced, in order. */
export interface PoolEvent {
  /** Which exec produced it. */
  exec: number;
  payload: DisplayPayload;
}

export interface ExecRequest {
  code: string;
  /** For tracebacks and the console header. */
  file: string | null;
  /** 1-based first line of `code` within `file`, for traceback line numbers. */
  startLine: number;
  /** What the user ran: the output labels the block with it. */
  scope: "cell" | "selection" | "file" | "expression";
  /**
   * Working directory for this exec; the console chdirs there and puts the
   * file's folder first on sys.path, so cells agree with a fresh-process run.
   */
  cwd: string | null;
}

export interface ExecResult {
  exec: number;
  ok: boolean;
  durationMs: number;
}

export interface VariableInfo {
  name: string;
  type: string;
  /** One line: `(400, 2) float64`, `DataFrame 400×5`, `int 7`. */
  summary: string;
  shape: number[] | null;
  dtype: string | null;
  /** Bytes, when cheap to know. */
  size: number | null;
  /** `cpu`, `cuda` or `mps` for a torch tensor or module (its first parameter); else null. */
  device?: string | null;
}

/** What the console says about itself (the `state` op). */
export interface ConsoleInfo {
  /** When the Python process started, in seconds since the epoch. */
  started: number;
  /** Pieces of code it has finished running, failed ones included. */
  execCount: number;
  /** The Python version, e.g. `3.12.4`. */
  python: string;
  /** The full path of the interpreter. */
  executable: string;
  /** Its working folder now. */
  cwd: string;
}

export type PoolStatus = "cold" | "starting" | "idle" | "busy" | "croaked";

/**
 * The client the UI talks to. `src/pool/client.ts` holds the live one; until
 * a kernel is wired in it is a stub that reports `cold`.
 */
export interface PoolClient {
  status: () => PoolStatus;
  /** Run code; events stream to the output model, the promise resolves at the end. */
  exec(request: ExecRequest): Promise<ExecResult>;
  /** Evaluate a name or expression without printing side effects; null if unknown. */
  inspect(expression: string): Promise<DisplayPayload | null>;
  variables(): Promise<VariableInfo[]>;
  /**
   * Plain-language checks on a DataFrame or 2-D array by name, as it is now;
   * null if it is neither. `target` is the student's choice of target column.
   */
  datasetHealth(name: string, target?: TargetChoice): Promise<DatasetHealth | null>;
  /** More rows of a table previously shown, with their labels; sorted across every row on request. */
  tableRows(ref: string, rowStart: number, count: number, sort?: TableSort): Promise<TablePage>;
  /** Draw an array shown earlier another way, when the student asks. */
  viewAs(ref: string, view: "images"): Promise<ViewReply>;
  /** Sample indices that landed in one confusion-matrix cell (true row, predicted col). */
  matrixCells(ref: string, row: number, col: number): Promise<number[]>;
  /**
   * Remove the student's names without restarting Python. Imported libraries
   * stay loaded. False when there is no console or it did not answer.
   */
  clearVariables(): Promise<boolean>;
  /** What the console says about itself; null when it is not running. */
  state(): Promise<ConsoleInfo | null>;
  interrupt(): Promise<void>;
  restart(): Promise<void>;
  shutdown(): Promise<void>;
}
