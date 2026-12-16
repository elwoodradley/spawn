// @vitest-environment jsdom
import { render } from "solid-js/web";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Cell, TablePage, TablePayload, TableSort } from "../../pool/protocol";

const tableRows =
  vi.fn<(ref: string, start: number, count: number, sort?: TableSort) => Promise<TablePage>>();
vi.mock("../../pool/client", () => ({ pool: () => ({ tableRows }) }));

const { default: TableBlock } = await import("./TableBlock");

/** 500 rows whose labels are shuffled string IDs; the maximum sits on row 450. */
const ids = Array.from({ length: 500 }, (_, i) => `id-${String((i * 37) % 500).padStart(4, "0")}`);
const values = Array.from({ length: 500 }, (_, i) => (i === 450 ? 9999 : i));

const payload = (): TablePayload => ({
  kind: "table",
  ref: "t1-1",
  source: "pandas",
  shape: [500, 1],
  columns: [{ name: "v", dtype: "float64", nulls: 0, stats: null }],
  index: ids.slice(0, 200),
  rows: values.slice(0, 200).map((v) => [v]),
  rowStart: 0,
});

const page = (start: number, more: Partial<TablePage> = {}): TablePage => ({
  status: "ok",
  message: null,
  rows: values.slice(start, start + 200).map((v): Cell[] => [v]),
  index: ids.slice(start, start + 200),
  rowStart: start,
  total: 500,
  sorted: false,
  notes: [],
  ...more,
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(() => <TableBlock payload={payload()} />, host);
  const scroller = host.querySelector(".sp-rich__scroll") as HTMLDivElement;
  const scrollTo = async (top: number) => {
    scroller.scrollTop = top;
    scroller.dispatchEvent(new Event("scroll"));
    await tick();
  };
  const labels = () => [...host.querySelectorAll("tbody th")].map((th) => th.textContent);
  const button = (text: string) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
  return { host, dispose, scrollTo, labels, button };
}

describe("TableBlock", () => {
  beforeEach(() => tableRows.mockReset());

  it("shows the real row labels on later pages, never invented numbers", async () => {
    tableRows.mockImplementation((_ref, start) => Promise.resolve(page(start)));
    const t = mount();
    expect(t.labels()[0]).toBe(ids[0]);
    await t.scrollTo(0);
    await t.scrollTo(0);
    expect(tableRows.mock.calls.map((c) => c[1])).toEqual([200, 400]);
    await t.scrollTo(22 * 445);
    expect(t.labels()).toContain(ids[450]);
    expect(t.labels()).not.toContain("450");
    const row = [...t.host.querySelectorAll("tbody tr")].find((tr) =>
      tr.textContent?.includes("9999"),
    );
    expect(row?.querySelector("th")?.textContent).toBe(ids[450]);
    t.dispose();
  });

  it("says a page could not be loaded and loads it on Retry", async () => {
    tableRows.mockRejectedValueOnce(new Error("pipe closed"));
    const t = mount();
    await t.scrollTo(0);
    const alert = t.host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Could not load more rows.");
    expect(alert?.textContent).toContain("Showing the 200 loaded so far.");
    // No silent stop, and no hammering either: scrolling does not retry by itself.
    await t.scrollTo(0);
    expect(tableRows).toHaveBeenCalledTimes(1);

    tableRows.mockResolvedValueOnce(page(200));
    t.button("Retry")?.click();
    await tick();
    expect(t.host.querySelector('[role="alert"]')).toBeNull();
    expect(t.host.textContent).toContain("400 of 500 rows loaded");
    t.dispose();
  });

  it("says the table is from an earlier run after the console restarted", async () => {
    const message =
      "This table is from an earlier run of the Interactive Console, which has restarted since. Run the cell again.";
    tableRows.mockResolvedValue(page(200, { status: "restarted", message, rows: [], index: [] }));
    const t = mount();
    await t.scrollTo(0);
    expect(t.host.querySelector('[role="alert"]')?.textContent).toContain(
      `Could not load more rows. ${message}`,
    );
    expect(t.button("Retry")).toBeDefined();
    t.dispose();
  });

  it("sorts across every row through the console and says so", async () => {
    tableRows.mockImplementation((_ref, start, _count, sort) =>
      Promise.resolve(
        sort
          ? page(start, {
              sorted: true,
              rows: [[9999], [499]],
              index: [ids[450] ?? "", ids[499] ?? ""],
            })
          : page(start),
      ),
    );
    const t = mount();
    const header = t.host.querySelector("thead th.sp-table__th");
    expect(header?.getAttribute("aria-sort")).toBe("none");
    const sortButton = header?.querySelector("button");
    sortButton?.click();
    await tick();
    sortButton?.click();
    await tick();
    expect(tableRows.mock.calls.at(-1)).toEqual(["t1-1", 0, 200, { column: 0, descending: true }]);
    expect(header?.getAttribute("aria-sort")).toBe("descending");
    expect(t.host.textContent).toContain("Sorted by v, descending, across all 500 rows");
    expect(t.labels()[0]).toBe(ids[450]);
    // Clearing the sort returns to the table's own order without asking again.
    const calls = tableRows.mock.calls.length;
    t.button("Clear sort")?.click();
    await tick();
    expect(tableRows).toHaveBeenCalledTimes(calls);
    expect(t.labels()[0]).toBe(ids[0]);
    expect(header?.getAttribute("aria-sort")).toBe("none");
    t.dispose();
  });

  it("falls back to the loaded rows when the console cannot sort, and labels it", async () => {
    tableRows.mockResolvedValue(
      page(0, {
        rows: [],
        index: [],
        message: "Sorting every row of a polars table is not available yet.",
      }),
    );
    const t = mount();
    const sortButton = t.host.querySelector<HTMLButtonElement>("thead th.sp-table__th button");
    sortButton?.click();
    await tick();
    sortButton?.click();
    await tick();
    expect(t.host.textContent).toContain(
      "Sorted by v, descending, among the 200 rows loaded so far (of 500). Sorting every row of a polars table is not available yet.",
    );
    // The largest of the loaded rows comes first, under its own label.
    expect(t.labels()[0]).toBe(ids[199]);
    t.dispose();
  });
});
