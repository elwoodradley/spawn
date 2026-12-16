import { describe, expect, it } from "vitest";

import { normalize, parseCssColor, previewRange, rampColor } from "./heatmap";
import {
  ariaSort,
  compareCells,
  describeColumn,
  formatCell,
  loadFailureReason,
  mergeNotes,
  nextSort,
  sortCaption,
  sortedOrder,
  visibleWindow,
} from "./table";

describe("visibleWindow", () => {
  it("renders the rows in view plus overscan and pads the rest", () => {
    const w = visibleWindow(220, 22, 280, 1000, 5);
    expect(w.start).toBe(5);
    expect(w.end).toBe(10 + 13 + 5);
    expect(w.topPad).toBe(5 * 22);
    expect(w.bottomPad).toBe((1000 - w.end) * 22);
  });

  it("clamps at both ends", () => {
    expect(visibleWindow(0, 22, 280, 3)).toEqual({ start: 0, end: 3, topPad: 0, bottomPad: 0 });
    expect(visibleWindow(0, 22, 280, 0).end).toBe(0);
    const tail = visibleWindow(99_999, 22, 280, 100);
    expect(tail.end).toBe(100);
    expect(tail.bottomPad).toBe(0);
  });
});

describe("cells", () => {
  it("sorts numbers numerically and nulls last either way", () => {
    const rows = [[3], [null], [1], ["b"], [2]];
    expect(sortedOrder(rows, 0, "asc")).toEqual([2, 4, 0, 3, 1]);
    expect(sortedOrder(rows, 0, "desc")).toEqual([3, 0, 4, 2, 1]);
    expect(compareCells(true, false)).toBeGreaterThan(0);
  });

  it("formats compactly", () => {
    expect(formatCell(null)).toBe("∅");
    expect(formatCell(0.123456)).toBe("0.1235");
    expect(formatCell(3)).toBe("3");
    expect(formatCell(1e-7)).toBe("1.000e-7");
    expect(formatCell(true)).toBe("True");
    expect(formatCell("x")).toBe("x");
  });
});

describe("sorting says what it covers", () => {
  it("cycles a header through ascending, descending and the table's own order", () => {
    const asc = nextSort(null, 2);
    expect(asc).toEqual({ column: 2, dir: "asc" });
    const desc = nextSort(asc, 2);
    expect(desc).toEqual({ column: 2, dir: "desc" });
    expect(nextSort(desc, 2)).toBeNull();
    expect(nextSort(desc, 0)).toEqual({ column: 0, dir: "asc" });
  });

  it("reports the sort to assistive technology per column", () => {
    expect(ariaSort(null, 0)).toBe("none");
    expect(ariaSort({ column: 1, dir: "asc" }, 1)).toBe("ascending");
    expect(ariaSort({ column: 1, dir: "desc" }, 1)).toBe("descending");
    expect(ariaSort({ column: 1, dir: "desc" }, 0)).toBe("none");
  });

  it("names the scope: every row, or only the rows loaded so far", () => {
    expect(sortCaption("v", "desc", "all", 200, 500)).toBe(
      "Sorted by v, descending, across all 500 rows",
    );
    expect(sortCaption("v", "asc", "loaded", 200, 12500)).toBe(
      "Sorted by v, ascending, among the 200 rows loaded so far (of 12,500)",
    );
  });

  it("gives a failed page its reason, or none when there is nothing to add", () => {
    expect(
      loadFailureReason({ status: "gone", message: "This table is no longer in memory." }),
    ).toBe("This table is no longer in memory.");
    expect(loadFailureReason({ status: "failed", message: null })).toBe(
      "The Interactive Console did not answer.",
    );
    expect(loadFailureReason({ status: "ok", message: null })).toBeNull();
  });

  it("merges notes without repeating one", () => {
    expect(mergeNotes(["a"], ["b", "a"])).toEqual(["a", "b"]);
    expect(mergeNotes(["a"], undefined)).toEqual(["a"]);
  });

  it("describes a column that was not summarised without inventing a null count", () => {
    expect(describeColumn({ name: "c", dtype: "float64", nulls: null, stats: null })).toBe(
      "float64",
    );
    expect(describeColumn({ name: "c", dtype: "object", nulls: 1, stats: null })).toBe(
      "object · 1 null",
    );
  });
});

describe("heatmap colours", () => {
  it("parses hex and rgb forms", () => {
    expect(parseCssColor("#0c1012")).toEqual([12, 16, 18]);
    expect(parseCssColor("#abc")).toEqual([170, 187, 204]);
    expect(parseCssColor(" rgba(111, 179, 210, 0.25) ")).toEqual([111, 179, 210]);
    expect(parseCssColor("tomato")).toBeNull();
  });

  it("ramps one hue from low to high and clamps", () => {
    expect(rampColor(0, [0, 0, 0], [100, 200, 50])).toEqual([0, 0, 0]);
    expect(rampColor(0.5, [0, 0, 0], [100, 200, 50])).toEqual([50, 100, 25]);
    expect(rampColor(2, [0, 0, 0], [100, 200, 50])).toEqual([100, 200, 50]);
    expect(rampColor(NaN, [0, 0, 0], [100, 200, 50])).toEqual([0, 0, 0]);
  });

  it("normalises within the preview range, ignoring NaN", () => {
    expect(
      previewRange([
        [1, NaN],
        [3, 2],
      ]),
    ).toEqual([1, 3]);
    expect(previewRange([[NaN]])).toBeNull();
    expect(normalize(2, 1, 3)).toBe(0.5);
    expect(normalize(5, 5, 5)).toBe(0.5);
  });
});
