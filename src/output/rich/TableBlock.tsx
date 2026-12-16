/**
 * A real table for a DataFrame page: sticky header with dtype and null
 * count (stats on hover), the rows' own labels in the index column, windowed
 * rows so 100k rows cost nothing, and more rows fetched from the Interactive
 * Console as you scroll.
 *
 * Sorting says what it covers. A header click asks the console to sort the
 * whole table and pages through that order; when the console cannot (or all
 * rows are already here) the loaded rows are sorted instead and the caption
 * says "among the N rows loaded so far". A page that cannot be loaded is
 * never a silent stop: the reason shows with a Retry button.
 */
import { createMemo, createSignal, For, Show, type JSX } from "solid-js";

import { pool } from "../../pool/client";
import type { Cell, DisplayPayload, TablePage } from "../../pool/protocol";
import {
  ariaSort,
  describeColumn,
  formatCell,
  isNumericDtype,
  loadFailureReason,
  mergeNotes,
  nextSort,
  sortCaption,
  sortedOrder,
  visibleWindow,
  type Sort,
} from "./table";

type Table = Extract<DisplayPayload, { kind: "table" }>;

interface Loaded {
  rows: Cell[][];
  index: Cell[];
}

const ROW_HEIGHT = 22;
const VIEWPORT = 280;
const PAGE = 200;

export default function TableBlock(props: { payload: Table; views?: JSX.Element }) {
  /** Rows in the table's own order. */
  const [base, setBase] = createSignal<Loaded>({
    rows: props.payload.rows,
    index: props.payload.index,
  });
  /** Rows in the console's sorted order, while a whole-table sort is on. */
  const [sorted, setSorted] = createSignal<Loaded | null>(null);
  const [sort, setSort] = createSignal<Sort | null>(null);
  /** Why the console did not sort the whole table, when it did not. */
  const [sortNote, setSortNote] = createSignal<string | null>(null);
  const [scrollTop, setScrollTop] = createSignal(0);
  const [loading, setLoading] = createSignal(false);
  const [failure, setFailure] = createSignal<{ reason: string | null } | null>(null);
  const [ended, setEnded] = createSignal<string | null>(null);
  const [notes, setNotes] = createSignal<string[]>(props.payload.notes ?? []);
  let scroller: HTMLDivElement | undefined;
  /** The latest request; an answer to an older one never touches `loading`. */
  let latest = 0;

  const total = () => props.payload.shape[0];
  const buffer = () => sorted() ?? base();
  const loaded = () => buffer().rows.length;
  const allLoaded = () => props.payload.rowStart + base().rows.length >= total();
  const sortKey = (s: Sort | null) => (s ? `${s.column}:${s.dir}` : "");

  const order = createMemo(() => {
    const s = sort();
    const rows = buffer().rows;
    return s && !sorted() ? sortedOrder(rows, s.column, s.dir) : rows.map((_, i) => i);
  });

  const win = createMemo(() => visibleWindow(scrollTop(), ROW_HEIGHT, VIEWPORT, loaded()));

  const caption = () => {
    const s = sort();
    if (!s) return null;
    const name = props.payload.columns[s.column]?.name ?? "";
    const scope = sorted() || allLoaded() ? "all" : "loaded";
    return sortCaption(name, s.dir, scope, loaded(), total());
  };

  /** Ask for one page and report how it went; never throws. */
  async function fetchPage(start: number, s: Sort | null): Promise<TablePage | null> {
    try {
      return await pool().tableRows(
        props.payload.ref,
        start,
        PAGE,
        s ? { column: s.column, descending: s.dir === "desc" } : undefined,
      );
    } catch {
      return null;
    }
  }

  async function loadMore(): Promise<void> {
    if (loading() || failure() || ended()) return;
    const s = sorted() ? sort() : null;
    const start = s ? loaded() : props.payload.rowStart + base().rows.length;
    if (start >= total()) return;
    const mine = ++latest;
    setLoading(true);
    const page = await fetchPage(start, s);
    if (mine === latest) setLoading(false);
    // The sort changed while this was on its way: the answer belongs to a view that is gone.
    if (s ? sortKey(s) !== sortKey(sort()) || !sorted() : false) return;
    if (!page || page.status !== "ok" || (s !== null && !page.sorted)) {
      if (mine === latest) setFailure({ reason: page ? loadFailureReason(page) : null });
      return;
    }
    setNotes((n) => mergeNotes(n, page.notes));
    if (page.rows.length === 0) {
      setEnded(
        `The table has ${page.total.toLocaleString("en-US")} rows now; nothing more to load.`,
      );
      return;
    }
    const add = (b: Loaded): Loaded =>
      // Only a page that continues exactly where the buffer ends is appended.
      (s ? b.rows.length : props.payload.rowStart + b.rows.length) === page.rowStart
        ? { rows: [...b.rows, ...page.rows], index: [...b.index, ...page.index] }
        : b;
    if (s) setSorted((b) => (b ? add(b) : b));
    else setBase(add);
  }

  const retry = () => {
    setFailure(null);
    void loadMore();
  };

  const onScroll = (e: Event) => {
    const el = e.currentTarget as HTMLDivElement;
    setScrollTop(el.scrollTop);
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - ROW_HEIGHT * 20) void loadMore();
  };

  async function applySort(next: Sort | null): Promise<void> {
    const mine = ++latest;
    setSort(next);
    setSorted(null);
    setSortNote(null);
    setFailure(null);
    setLoading(false);
    setScrollTop(0);
    if (scroller) scroller.scrollTop = 0;
    // Nothing to ask when the sort is cleared or every row is already here.
    if (!next || allLoaded()) return;
    setLoading(true);
    const page = await fetchPage(0, next);
    if (mine !== latest) return;
    setLoading(false);
    if (page?.status === "ok" && page.sorted) {
      setNotes((n) => mergeNotes(n, page.notes));
      setSorted({ rows: page.rows, index: page.index });
    } else {
      setSortNote(
        (page && loadFailureReason(page)) ?? "The Interactive Console could not sort every row.",
      );
    }
  }

  const slice = () => order().slice(win().start, win().end);

  return (
    <div class="sp-rich sp-rich--table">
      <div class="sp-rich__bar">
        <span class="sp-rich__badge mono">
          {props.payload.shape[0]} × {props.payload.shape[1]}
        </span>
        <span class="sp-rich__muted">{props.payload.source}</span>
        <span class="sp-rich__muted mono">
          {loaded() < total() ? `${loaded()} of ${total()} rows loaded` : `${total()} rows`}
        </span>
      </div>
      {props.views}
      <Show when={caption()}>
        <div class="sp-rich__notice" role="status">
          <span>
            {caption()}
            {sortNote() ? `. ${sortNote()}` : ""}
          </span>
          <button type="button" class="sp-rich__button" onClick={() => void applySort(null)}>
            Clear sort
          </button>
        </div>
      </Show>
      <div
        class="sp-rich__scroll"
        style={{ "max-height": `${VIEWPORT}px` }}
        onScroll={onScroll}
        ref={(el) => (scroller = el)}
      >
        <table class="sp-table">
          <thead>
            <tr>
              <th class="sp-table__index" scope="col" aria-label="row label" />
              <For each={props.payload.columns}>
                {(col, i) => (
                  <th
                    class="sp-table__th"
                    classList={{ "is-numeric": isNumericDtype(col.dtype) }}
                    scope="col"
                    aria-sort={ariaSort(sort(), i())}
                  >
                    <button
                      type="button"
                      class="sp-table__sort"
                      title={`${describeColumn(col)}\nSort by ${col.name}${allLoaded() ? "" : ` (all ${total()} rows when the Interactive Console can, otherwise the rows loaded so far)`}`}
                      onClick={() => void applySort(nextSort(sort(), i()))}
                    >
                      <span class="sp-table__name">
                        {col.name}
                        {ariaSort(sort(), i()) === "ascending"
                          ? " ↑"
                          : ariaSort(sort(), i()) === "descending"
                            ? " ↓"
                            : ""}
                      </span>
                      <span class="sp-table__meta mono">
                        {col.dtype}
                        {col.nulls !== null && col.nulls > 0 ? ` · ${col.nulls} ∅` : ""}
                      </span>
                    </button>
                  </th>
                )}
              </For>
            </tr>
          </thead>
          <tbody>
            <tr aria-hidden="true">
              <td
                colSpan={props.payload.columns.length + 1}
                style={{ height: `${win().topPad}px` }}
              />
            </tr>
            <For each={slice()}>
              {(rowIdx) => (
                <tr class="sp-table__row" style={{ height: `${ROW_HEIGHT}px` }}>
                  <th class="sp-table__index mono" scope="row">
                    {formatCell(buffer().index[rowIdx] ?? null)}
                  </th>
                  <For each={buffer().rows[rowIdx] ?? []}>
                    {(cell) => (
                      <td
                        class="sp-table__td mono"
                        classList={{
                          "is-numeric": typeof cell === "number",
                          "is-null": cell === null,
                          "is-string": typeof cell === "string",
                        }}
                        title={formatCell(cell)}
                      >
                        {formatCell(cell)}
                      </td>
                    )}
                  </For>
                </tr>
              )}
            </For>
            <tr aria-hidden="true">
              <td
                colSpan={props.payload.columns.length + 1}
                style={{ height: `${win().bottomPad}px` }}
              />
            </tr>
          </tbody>
        </table>
        <Show when={loading()}>
          <div class="sp-rich__muted sp-rich__loading">loading…</div>
        </Show>
      </div>
      <Show when={failure()}>
        {(f) => (
          <div class="sp-rich__notice is-warn" role="alert">
            <span>
              Could not load more rows.{f().reason ? ` ${f().reason}` : ""} Showing the {loaded()}{" "}
              loaded so far.
            </span>
            <button type="button" class="sp-rich__button" onClick={retry}>
              Retry
            </button>
          </div>
        )}
      </Show>
      <Show when={ended()}>
        <div class="sp-rich__notice" role="status">
          {ended()}
        </div>
      </Show>
      <For each={notes()}>{(note) => <div class="sp-rich__notice">{note}</div>}</For>
    </div>
  );
}
