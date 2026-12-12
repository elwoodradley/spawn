/**
 * Charts from a program started with Run.
 *
 * SPAWN's matplotlib backend (src-tauri/src/proc/spawn_run_backend.py) writes
 * each shown figure to stdout as one escape sequence holding a JSON payload.
 * `FigureStream` takes those sequences out of the text, in order, so the
 * chart lands in the results exactly where the program showed it.
 *
 * Output arrives in chunks, and a chart is larger than a chunk, so a sequence
 * usually starts in one chunk and ends several later. The unfinished part is
 * held back until its end arrives.
 */
import type { DisplayPayload } from "../pool/protocol";

export const FIGURE_START = "\x1b]7770;sp-chart;";
export const FIGURE_END = "\x07";

/** Longer than any chart: an unfinished sequence this long is given up on. */
export const MAX_FIGURE_CHARS = 64 * 1024 * 1024;

export type FigurePayload = Extract<DisplayPayload, { kind: "figure" }>;
export type FigurePiece = { text: string } | { figure: FigurePayload };

export class FigureStream {
  private held = "";

  /** Feed one chunk of stdout; get back text and charts in the order printed. */
  push(chunk: string): FigurePiece[] {
    let text = this.held + chunk;
    this.held = "";
    const pieces: FigurePiece[] = [];
    for (;;) {
      const start = text.indexOf(FIGURE_START);
      if (start === -1) break;
      const end = text.indexOf(FIGURE_END, start + FIGURE_START.length);
      if (end === -1) {
        if (text.length - start > MAX_FIGURE_CHARS) break;
        if (start > 0) pieces.push({ text: text.slice(0, start) });
        this.held = text.slice(start);
        return pieces;
      }
      if (start > 0) pieces.push({ text: text.slice(0, start) });
      const figure = parseFigure(text.slice(start + FIGURE_START.length, end));
      if (figure) pieces.push({ figure });
      text = text.slice(end + FIGURE_END.length);
    }
    // A chunk can also end partway through the start marker itself.
    const cut = partialStart(text);
    if (cut > 0) {
      this.held = text.slice(text.length - cut);
      text = text.slice(0, text.length - cut);
    }
    if (text.length > 0) pieces.push({ text });
    return pieces;
  }

  /** The run is over: whatever was held back is ordinary text after all. */
  end(): string {
    const rest = this.held;
    this.held = "";
    // An unfinished chart is megabytes of base64; nobody wants that printed.
    return rest.startsWith(FIGURE_START) ? "" : rest;
  }
}

/** How many characters at the end of `text` could be the start of a marker. */
function partialStart(text: string): number {
  const most = Math.min(text.length, FIGURE_START.length - 1);
  for (let n = most; n > 0; n--) {
    if (FIGURE_START.startsWith(text.slice(text.length - n))) return n;
  }
  return 0;
}

function parseFigure(json: string): FigurePayload | null {
  try {
    const value = JSON.parse(json) as Partial<FigurePayload>;
    if (value.kind !== "figure" || typeof value.data !== "string") return null;
    if (value.format !== "png" && value.format !== "svg") return null;
    return {
      kind: "figure",
      format: value.format,
      data: value.data,
      width: Number(value.width) || 0,
      height: Number(value.height) || 0,
      title: typeof value.title === "string" ? value.title : null,
    };
  } catch {
    return null;
  }
}
