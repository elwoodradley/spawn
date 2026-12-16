/**
 * The output model: what the output panel shows.
 *
 * Child output arrives as arbitrary chunks. This model turns them into lines,
 * honouring `\r` and backspace the way a terminal does (tqdm and Keras
 * rewrite their bars in place),
 * stripping ANSI escapes, tagging each line by stream, and marking stderr
 * lines that belong to a Python traceback as croaks with a clickable link.
 *
 * Appends are queued and applied by `flush()`, which the panel schedules once
 * per animation frame, so a loop printing thousands of lines a second costs
 * one render per frame. Lines live in a Solid store so the panel re-renders
 * only the rows that changed.
 */
import { createSignal, type Accessor } from "solid-js";
import { createStore, produce, type SetStoreFunction } from "solid-js/store";

import { withEditedNote } from "../pool/labels";
import type { DisplayPayload } from "../pool/protocol";
import { isUserFrame } from "../errors/frames";
import { isCroakContinuation, isCroakEnd, isCroakStart, parseFrameLine } from "./croak";

export type Stream = "stdout" | "stderr" | "stdin" | "croak" | "system" | "pool";

export interface OutputLink {
  file: string;
  line: number;
}

export interface OutputLine {
  id: number;
  stream: Stream;
  text: string;
  /** Wall-clock ms when the line was opened, for the timestamps gutter. */
  at: number;
  link?: OutputLink;
  /** A rich block from the pool (figure, table, array…). `text` is its summary. */
  rich?: DisplayPayload;
  /** Which pool exec produced a rich block. */
  exec?: number;
  /** How a note from SPAWN reads: a run that finished, was stopped, failed. */
  tone?: Tone;
  /** The labelled block of results this line belongs to (see `beginBlock`). */
  block?: number;
  /** Set on the line that labels a block: where its results came from. */
  label?: BlockKind;
  /** The code that produced this line's block has been edited since it ran. */
  edited?: boolean;
}

/** A new Python process, or the Interactive Console with its variables. */
export type BlockKind = "fresh" | "console";

export type Tone = "ok" | "warn" | "error";

export interface OutputModelOptions {
  /** Oldest lines are dropped past this. */
  maxLines?: number;
  /** How to defer `flush`; the panel passes requestAnimationFrame. */
  schedule?: (flush: () => void) => void;
  /**
   * How to wait before calling an unfinished line a question (see
   * `promptLine`). Returns a function that cancels the wait. Without one the
   * line counts at once, which is what tests want.
   */
  promptDelay?: (confirm: () => void) => () => void;
}

// CSI sequences (colours, cursor moves), OSC sequences (titles), lone ESC+char.
// eslint-disable-next-line no-control-regex -- matching ESC is the whole point
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;

/** An escape sequence cut off at the end of a chunk; the rest is in the next. */
// eslint-disable-next-line no-control-regex -- matching ESC is the whole point
const ESC_TAIL = /\x1b(?:\[[0-9;?]*[ -/]*|\][^\x07\x1b]*)?$/;
/** Longer than any colour or title sequence: a stray ESC, not a split one. */
const MAX_ESC_TAIL = 256;

export function stripAnsi(text: string): string {
  return text.replace(ANSI, "");
}

interface Pending {
  stream: Stream;
  text: string;
  tone?: Tone;
  rich?: DisplayPayload;
  exec?: number;
  block?: number;
  label?: BlockKind;
}

interface OpenLine {
  id: number;
  /** Write position within the line; `\r` resets it to 0. */
  col: number;
}

export const DEFAULT_MAX_LINES = 10_000;
/**
 * A line with no line break is cut here and continued on the next row.
 * `while True: print(".", end="")` would otherwise grow one row for ever,
 * which the line cap never sees.
 */
export const MAX_LINE_CHARS = 20_000;

export class OutputModel {
  /** Reactive: read inside Solid components, never mutate directly. */
  readonly lines: OutputLine[];
  private readonly setLines: SetStoreFunction<OutputLine[]>;
  private readonly maxLines: number;
  private readonly schedule: (flush: () => void) => void;
  private pending: Pending[] = [];
  private scheduled = false;
  private afterFlush: (() => void)[] = [];
  private nextId = 1;
  /** One unterminated line per stream, so stdout and stderr never merge. */
  private open: Partial<Record<Stream, OpenLine>> = {};
  private escTail: Partial<Record<Stream, string>> = {};
  private inCroak = false;
  /** Lines discarded by the cap since the last clear. Reactive. */
  readonly dropped: Accessor<number>;
  private readonly setDropped: (n: number) => void;
  /**
   * The id of the line a program is most likely waiting on: the last line,
   * written to stdout, with text and no newline yet. That is what `input()`
   * leaves behind ("Net price: "). Null otherwise. Reactive.
   *
   * `print("Loading", end="")` leaves the same thing behind for a moment, and
   * so does a chunk of output that happens to end mid-line. So a line only
   * counts once it has stayed last and unchanged for `promptDelay`.
   */
  readonly promptLine: Accessor<number | null>;
  private readonly setPromptLine: (id: number | null) => void;
  private readonly promptDelay?: (confirm: () => void) => () => void;
  private cancelPrompt: (() => void) | null = null;
  /** The block that output arriving now belongs to; 0 before the first label. */
  private block = 0;
  private nextBlock = 1;
  /** The block of the item being written during a flush. */
  private writing = 0;
  private readonly editedBlocks = new Set<number>();
  /** Bumped when a label line appears or a block's edited mark changes. Reactive. */
  readonly marks: Accessor<number>;
  private readonly setMarks: (n: number) => void;
  private marksChanged = false;

  constructor(options: OutputModelOptions = {}) {
    const [lines, setLines] = createStore<OutputLine[]>([]);
    const [dropped, setDropped] = createSignal(0);
    this.dropped = dropped;
    this.setDropped = setDropped;
    const [promptLine, setPromptLine] = createSignal<number | null>(null);
    this.promptLine = promptLine;
    this.setPromptLine = setPromptLine;
    const [marks, setMarks] = createSignal(0);
    this.marks = marks;
    this.setMarks = setMarks;
    this.lines = lines;
    this.setLines = setLines;
    this.maxLines = options.maxLines ?? DEFAULT_MAX_LINES;
    this.schedule = options.schedule ?? ((flush) => flush());
    this.promptDelay = options.promptDelay;
  }

  /** Queue text for a stream. Applied on the next `flush`. */
  append(stream: Stream, text: string, tone?: Tone, label?: BlockKind): void {
    // Hold back an escape sequence split across two reads, so `\x1b[3` +
    // `2m` is stripped whole instead of showing `[32m` in the output.
    let whole = (this.escTail[stream] ?? "") + text;
    delete this.escTail[stream];
    const tail = ESC_TAIL.exec(whole);
    if (tail && tail[0].length <= MAX_ESC_TAIL) {
      this.escTail[stream] = tail[0];
      whole = whole.slice(0, tail.index);
    }
    if (whole.length === 0) return;
    this.pending.push({ stream, text: whole, tone, block: this.block, label });
    if (!this.scheduled) {
      this.scheduled = true;
      this.schedule(() => this.flush());
    }
  }

  /**
   * Call `done` once everything appended so far is on screen: at the end of
   * the next flush, or at once when nothing is waiting. The run controller
   * uses this to tell Rust it is ready for more output.
   */
  whenFlushed(done: () => void): void {
    if (this.scheduled) this.afterFlush.push(done);
    else done();
  }

  /** A one-line note from SPAWN itself, always on its own line. */
  system(text: string, tone?: Tone): void {
    this.append("system", `${text}\n`, tone);
  }

  /**
   * Start a block of results with the line that says where they came from.
   * Everything written until the next label belongs to the block, so the
   * whole block can later be marked as coming from code that has changed.
   * Returns the block's number.
   */
  beginBlock(label: string, kind: BlockKind): number {
    this.block = this.nextBlock++;
    this.append("system", `${label}\n`, undefined, kind);
    return this.block;
  }

  /**
   * Say (or stop saying) that a console block's code has been edited since
   * it ran: the label gains the note and the block's lines are flagged so
   * the panel can draw them muted. A block from Run is never marked.
   */
  setBlockEdited(block: number, edited: boolean): void {
    if (this.editedBlocks.has(block) === edited) return;
    this.flush();
    if (edited) this.editedBlocks.add(block);
    else this.editedBlocks.delete(block);
    this.setLines(
      produce((lines) => {
        for (let i = lines.length - 1; i >= 0; i--) {
          const line = lines[i];
          if (!line || line.block === undefined) continue;
          if (line.block < block) break;
          if (line.block !== block) continue;
          line.edited = edited;
          if (line.label === "console") line.text = withEditedNote(line.text, edited);
        }
      }),
    );
    this.setMarks(this.marks() + 1);
  }

  /**
   * A rich block from the pool. Queued like text so it lands in order with
   * the prints around it; it closes every open line first so it sits on a
   * row of its own.
   */
  appendRich(payload: DisplayPayload, exec: number): void {
    this.pending.push({
      stream: "pool",
      text: richSummary(payload),
      rich: payload,
      exec,
      block: this.block,
    });
    if (!this.scheduled) {
      this.scheduled = true;
      this.schedule(() => this.flush());
    }
  }

  clear(): void {
    this.pending = [];
    this.settle();
    this.open = {};
    this.escTail = {};
    this.inCroak = false;
    this.block = 0;
    this.editedBlocks.clear();
    this.setLines([]);
    this.setDropped(0);
    this.cancelPrompt?.();
    this.cancelPrompt = null;
    this.setPromptLine(null);
  }

  /** Everything currently shown, one line per row, for copy and save. */
  text(): string {
    return this.lines.map((l) => l.text).join("\n");
  }

  /** Apply queued appends. Safe to call with nothing queued. */
  flush(): void {
    this.scheduled = false;
    if (this.pending.length === 0) {
      this.settle();
      return;
    }
    const batch = this.dropSurplus(this.pending);
    this.pending = [];
    this.setLines(
      produce((lines) => {
        for (const item of batch) {
          this.writing = item.block ?? 0;
          if (item.rich) this.writeRich(lines, item);
          else {
            const from = lines.length;
            this.write(lines, item.stream, stripAnsi(item.text));
            const first = lines[from];
            if (item.label && first) {
              first.label = item.label;
              this.marksChanged = true;
            }
            for (let i = from; item.tone && i < lines.length; i++) {
              const line = lines[i];
              if (line) line.tone = item.tone;
            }
          }
        }
        this.trim(lines);
        const last = lines[lines.length - 1];
        const open = this.open.stdout;
        this.proposePrompt(
          open && last && last.id === open.id && last.text.length > 0 ? open.id : null,
        );
      }),
    );
    if (this.marksChanged) {
      this.marksChanged = false;
      this.setMarks(this.marks() + 1);
    }
    this.settle();
  }

  /** Every flush is new output, so any wait in progress starts over. */
  private proposePrompt(id: number | null): void {
    this.cancelPrompt?.();
    this.cancelPrompt = null;
    if (id === null || !this.promptDelay) {
      this.setPromptLine(id);
      return;
    }
    // The line already showing as the question has only grown (an answer
    // being echoed, say); it does not have to prove itself again.
    if (id === this.promptLine()) return;
    this.setPromptLine(null);
    this.cancelPrompt = this.promptDelay(() => {
      this.cancelPrompt = null;
      this.setPromptLine(id);
    });
  }

  private settle(): void {
    if (this.afterFlush.length === 0) return;
    const waiting = this.afterFlush;
    this.afterFlush = [];
    for (const done of waiting) done();
  }

  /**
   * A batch holding more lines than the panel keeps would be written row by
   * row and then thrown away by `trim`, which is what makes a runaway print
   * loop crawl. Cut the lines nobody will see out of the text first: only the
   * last `maxLines` line breaks of the batch survive, and the rest count as
   * dropped. Text from SPAWN itself and rich blocks are never cut.
   */
  private dropSurplus(batch: Pending[]): Pending[] {
    let breaks = 0;
    for (let i = batch.length - 1; i >= 0; i--) {
      const item = batch[i];
      if (!item || item.rich || (item.stream !== "stdout" && item.stream !== "stderr")) continue;
      const text = item.text;
      for (let at = text.lastIndexOf("\n"); at >= 0; at = text.lastIndexOf("\n", at - 1)) {
        breaks++;
        if (breaks <= this.maxLines) {
          if (at === 0) break;
          continue;
        }
        // Everything up to and including this break scrolls out of the cap.
        let lost = countBreaks(text, at + 1);
        const kept: Pending[] = [{ ...item, text: text.slice(at + 1) }];
        for (let j = i - 1; j >= 0; j--) {
          const earlier = batch[j];
          if (!earlier) continue;
          if (earlier.rich || (earlier.stream !== "stdout" && earlier.stream !== "stderr")) {
            kept.unshift(earlier);
          } else lost += countBreaks(earlier.text, earlier.text.length);
        }
        // What is cut is whole lines: nothing of them is left to continue.
        this.open = {};
        this.inCroak = false;
        this.setDropped(this.dropped() + lost);
        return [...kept, ...batch.slice(i + 1)];
      }
    }
    return batch;
  }

  private write(lines: OutputLine[], stream: Stream, text: string): void {
    // What the user typed answers whatever prompt is pending, so the prompt's
    // unterminated line ends here; the program's reply then starts fresh
    // instead of being glued onto the prompt. A note from SPAWN ("exited…",
    // "run b.py…") ends them too, so the next run's first output lands under
    // its own header, not on the last run's unfinished line above it.
    if (stream === "stdin" && this.open.stdout && !this.open.stderr) {
      // An answer typed at a prompt goes on the prompt's own line, as it
      // would in a terminal: "Net price: 100". Its newline ends the line.
      stream = "stdout";
    } else if (stream === "stdin" || stream === "system") {
      if (this.open.stdout) this.closeLine(lines, "stdout");
      if (this.open.stderr) this.closeLine(lines, "stderr");
    }
    // eslint-disable-next-line no-control-regex -- backspace is a cursor move here
    for (const token of text.split(/(\r\n|\n|\r|\x08+)/)) {
      if (token === "") continue;
      if (token === "\n" || token === "\r\n") this.closeLine(lines, stream);
      else if (token === "\r") this.ensureOpen(lines, stream).col = 0;
      else if (token.startsWith("\x08")) {
        // Backspace moves the cursor left, as in a terminal. Keras redraws
        // its progress bar with a run of them before the `\r`.
        const open = this.ensureOpen(lines, stream);
        open.col = Math.max(0, open.col - token.length);
      } else this.overwrite(lines, stream, token);
    }
  }

  private writeRich(lines: OutputLine[], item: Pending): void {
    for (const stream of Object.keys(this.open) as Stream[]) this.closeLine(lines, stream);
    lines.push({
      id: this.nextId++,
      stream: "pool",
      text: item.text,
      at: Date.now(),
      rich: item.rich,
      exec: item.exec,
      ...this.blockFields(),
    });
  }

  /** What a line being written now carries about its block. */
  private blockFields(): Pick<OutputLine, "block" | "edited"> {
    if (this.writing === 0) return {};
    if (!this.editedBlocks.has(this.writing)) return { block: this.writing };
    this.marksChanged = true;
    return { block: this.writing, edited: true };
  }

  private ensureOpen(lines: OutputLine[], stream: Stream): OpenLine {
    let open = this.open[stream];
    if (!open) {
      open = { id: this.nextId++, col: 0 };
      lines.push({ id: open.id, stream, text: "", at: Date.now(), ...this.blockFields() });
      this.open[stream] = open;
    }
    return open;
  }

  private overwrite(lines: OutputLine[], stream: Stream, segment: string): void {
    let open = this.ensureOpen(lines, stream);
    let line = lines[findIndex(lines, open.id)];
    if (!line) {
      // The line cap dropped this stream's unfinished line (a tqdm bar on
      // stderr while thousands of prints go to stdout); start a new one
      // rather than losing everything the stream writes from now on.
      delete this.open[stream];
      open = this.ensureOpen(lines, stream);
      line = lines[lines.length - 1];
      if (!line) return;
    }
    if (open.col >= MAX_LINE_CHARS) {
      this.closeLine(lines, stream);
      open = this.ensureOpen(lines, stream);
      line = lines[lines.length - 1];
      if (!line) return;
    }
    const room = MAX_LINE_CHARS - open.col;
    const head = segment.length > room ? segment.slice(0, room) : segment;
    line.text =
      open.col >= line.text.length
        ? line.text + head
        : line.text.slice(0, open.col) + head + line.text.slice(open.col + head.length);
    open.col += head.length;
    if (head.length < segment.length) this.overwrite(lines, stream, segment.slice(room));
  }

  private closeLine(lines: OutputLine[], stream: Stream): void {
    const open = this.ensureOpen(lines, stream);
    delete this.open[stream];
    if (stream !== "stderr") return;
    const line = lines[findIndex(lines, open.id)];
    if (!line) return;
    if (this.classify(line.text) === "croak") {
      line.stream = "croak";
      const frame = parseFrameLine(line.text);
      // Only the student's own files are links. A frame inside pandas or the
      // standard library would open as an ordinary editable tab, and the
      // next Run saves every open file.
      if (frame && isUserFrame(frame)) line.link = { file: frame.file, line: frame.line };
    }
  }

  /** Track whether we are inside a traceback across stderr lines. */
  private classify(text: string): Stream {
    if (this.inCroak) {
      if (isCroakEnd(text)) {
        this.inCroak = false;
        return "croak";
      }
      if (isCroakContinuation(text)) return "croak";
      this.inCroak = false;
      return "stderr";
    }
    if (isCroakStart(text)) {
      this.inCroak = true;
      return "croak";
    }
    return "stderr";
  }

  private trim(lines: OutputLine[]): void {
    const excess = lines.length - this.maxLines;
    if (excess > 0) {
      lines.splice(0, excess);
      this.setDropped(this.dropped() + excess);
    }
  }
}

/** Line breaks in the first `end` characters of `text`. */
function countBreaks(text: string, end: number): number {
  let n = 0;
  for (let at = text.indexOf("\n"); at >= 0 && at < end; at = text.indexOf("\n", at + 1)) n++;
  return n;
}

/** Open lines are always near the end, so search backwards. */
function findIndex(lines: OutputLine[], id: number): number {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i]?.id === id) return i;
  }
  return -1;
}

/** One line of text standing in for a rich block in copy, save and find. */
export function richSummary(payload: DisplayPayload): string {
  switch (payload.kind) {
    case "text":
      return payload.text;
    case "figure":
      return `[figure ${payload.width}×${payload.height}${payload.title ? ` ${payload.title}` : ""}]`;
    case "table":
      return `[table ${payload.shape[0]}×${payload.shape[1]} ${payload.columns.map((c) => c.name).join(", ")}]`;
    case "array":
      return `[${payload.library} array shape (${payload.shape.join(", ")}) ${payload.dtype}]`;
    case "matrix":
      return `[confusion matrix ${payload.values.length}×${payload.values.length}]`;
    case "images":
      return `[${payload.count} images (${payload.shape.join(", ")}) ${payload.dtype}]`;
    case "html":
      return "[html]";
    case "dataset":
      return `[dataset check ${payload.name}: ${payload.health.findings.map((f) => f.title).join("; ") || "no problems found"}]`;
    case "error":
      return `${payload.type}: ${payload.message}`;
  }
}
