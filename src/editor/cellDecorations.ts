/**
 * Cell chrome in the editor: marker lines get a full-width tint, a gutter
 * mark and a "run" button at their end; the cell the cursor is in gets a
 * faint left border. Plus the editor-level keys that spawn cells, bound at
 * high precedence because CodeMirror otherwise owns Shift-Enter.
 *
 * The run button also says what state the cell is in (ran at 14:02, edited
 * since it ran, ran before the cell above); the words and the rules are in
 * pool/cellState.ts, the log they are read from in pool/execTracker.ts.
 */
import { Prec, RangeSet, RangeSetBuilder, StateEffect, type Extension } from "@codemirror/state";
import {
  Decoration,
  type EditorView,
  gutter,
  GutterMarker,
  keymap,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";

import { runCommand } from "../app/commands";
import { markerText, markerTitle, type CellStatus } from "../pool/cellState";
import { onCellStatesChanged, statesFor, trackEdit, trackedFile } from "../pool/execTracker";
import { cellAt, hasCellMarkers, parseCells, type CellRange } from "./cells";

/** Who runs a cell when its button is clicked. Set by the pool commands. */
let runCellAt: ((view: EditorView, pos: number) => void) | null = null;
export function setCellRunner(runner: ((view: EditorView, pos: number) => void) | null): void {
  runCellAt = runner;
}

/** Who opens the small menu beside a cell's run button. Set by the pool commands. */
type CellMenu = (view: EditorView, pos: number, x: number, y: number) => void;
let openCellMenu: CellMenu | null = null;
export function setCellMenu(menu: CellMenu | null): void {
  openCellMenu = menu;
}

/** A run started, finished or was forgotten: the marker lines need redrawing. */
const cellStatesChanged = StateEffect.define<null>();

const markerLine = Decoration.line({ class: "sp-cell-marker" });
const activeLine = Decoration.line({ class: "sp-cell-active" });

class SpawnButton extends WidgetType {
  private readonly text: string;
  private readonly title: string;
  constructor(
    private readonly pos: number,
    private readonly status: CellStatus,
  ) {
    super();
    this.text = markerText(status);
    this.title = markerTitle(status);
  }
  eq(other: SpawnButton): boolean {
    return other.pos === this.pos && other.text === this.text && other.title === this.title;
  }
  toDOM(view: EditorView): HTMLElement {
    const group = document.createElement("span");
    group.className = `sp-cell-run is-${this.status.state}`;
    const button = document.createElement("button");
    button.className = "sp-cell-spawn";
    button.type = "button";
    button.title = this.title;
    button.textContent = this.text;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", (event) => {
      event.preventDefault();
      runCellAt?.(view, this.pos);
    });
    const openMenu = (event: MouseEvent) => {
      event.preventDefault();
      openCellMenu?.(view, this.pos, event.clientX, event.clientY);
    };
    button.addEventListener("contextmenu", openMenu);
    const more = document.createElement("button");
    more.className = "sp-cell-more";
    more.type = "button";
    more.title = "More ways to run this cell";
    more.setAttribute("aria-label", more.title);
    more.textContent = "▾";
    more.addEventListener("mousedown", (event) => event.preventDefault());
    more.addEventListener("click", openMenu);
    group.append(button, more);
    return group;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

function buildDecorations(view: EditorView): DecorationSet {
  const doc = view.state.doc;
  const cells = parseCells(doc);
  if (cells.length <= 1 && cells[0]?.markerLine === null) return Decoration.none;
  const builder = new RangeSetBuilder<Decoration>();
  const head = view.state.selection.main.head;
  const active = cellAt(cells, head);
  const states = statesFor(trackedFile(), doc, cells);
  const notRun: CellStatus = { state: "notRun", at: null, seq: null };
  // Decorations must be added in document order, so walk lines once.
  for (const { from, to } of view.visibleRanges) {
    let line = doc.lineAt(from);
    for (;;) {
      const cell = cellAt(cells, line.from);
      const isMarker = cell?.markerLine === line.number;
      if (isMarker) {
        builder.add(line.from, line.from, markerLine);
      } else if (active && cell?.index === active.index && cells.length > 1) {
        builder.add(line.from, line.from, activeLine);
      }
      // The lines above the first marker (usually the imports) are a cell
      // too. Without a button there, the first "run" a learner sees is on
      // the second cell, and it fails because the imports never ran.
      const isTop = cell?.markerLine === null && cell.fromLine === line.number;
      if ((isMarker || isTop) && cell) {
        builder.add(
          line.to,
          line.to,
          Decoration.widget({
            widget: new SpawnButton(cell.from, states[cell.index] ?? notRun),
            side: 1,
          }),
        );
      }
      if (line.to >= to || line.number >= doc.lines) break;
      line = doc.line(line.number + 1);
    }
  }
  return builder.finish();
}

const cellPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    private readonly unsubscribe: () => void;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
      this.unsubscribe = onCellStatesChanged(() =>
        view.dispatch({ effects: cellStatesChanged.of(null) }),
      );
    }
    update(update: ViewUpdate): void {
      const file = trackedFile();
      // Before the marker lines are redrawn: results follow their code
      // through the edit, and the edit may be what makes one "edited".
      if (update.docChanged && file !== null) {
        trackEdit(file, (pos, assoc) => update.changes.mapPos(pos, assoc), update.state.doc);
      }
      const told = update.transactions.some((tr) =>
        tr.effects.some((effect) => effect.is(cellStatesChanged)),
      );
      if (update.docChanged || update.selectionSet || update.viewportChanged || told) {
        this.decorations = buildDecorations(update.view);
      }
    }
    destroy(): void {
      this.unsubscribe();
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

class CellMark extends GutterMarker {
  toDOM(): Node {
    const el = document.createElement("span");
    el.className = "sp-cell-gutter-mark";
    el.textContent = "%%";
    return el;
  }
}
const cellMark = new CellMark();

const cellGutter = gutter({
  class: "sp-cell-gutter",
  markers: (view) => {
    const cells = parseCells(view.state.doc);
    const builder = new RangeSetBuilder<GutterMarker>();
    for (const cell of cells) {
      if (cell.markerLine !== null) builder.add(cell.from, cell.from, cellMark);
    }
    return cells.some((c) => c.markerLine !== null) ? builder.finish() : RangeSet.empty;
  },
  initialSpacer: () => cellMark,
});

/** Keys that CodeMirror would otherwise consume. */
/**
 * Shift+Enter runs a cell only in a file that has cells. In a plain file it
 * is almost always a slip (Shift still held after a capital letter or a
 * quote), and running the whole file in the Interactive Console, input()
 * calls and all, is a surprising answer to a slip. There it is an ordinary
 * Enter. The menu commands still run a plain file in the console on purpose.
 */
const inCellFile =
  (id: string) =>
  (view: EditorView): boolean =>
    hasCellMarkers(view.state.doc) ? run(id) : false;

const cellKeymap = Prec.high(
  keymap.of([
    { key: "Shift-Enter", run: inCellFile("pool.spawnCell") },
    { key: "Mod-Shift-Enter", run: inCellFile("pool.spawnCellStay") },
    { key: "Alt-Enter", run: () => run("pool.spawnSelection") },
  ]),
);

function run(id: string): boolean {
  void runCommand(id);
  return true;
}

/** Everything cell-related the editor needs. */
export function cellExtensions(): Extension[] {
  return [cellPlugin, cellGutter, cellKeymap];
}

export type { CellRange };
