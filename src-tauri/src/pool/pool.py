"""SPAWN pool: the persistent kernel.

Stdlib only, so it runs in any interpreter SPAWN is pointed at. Launched by
SPAWN with SPAWN_POOL_PORT and SPAWN_POOL_TOKEN in the environment; connects
to 127.0.0.1:port, sends the token, then exchanges JSON lines:

  request  {"id": 1, "op": "exec", "code": "...", "file": "...", "startLine": 12, "scope": "cell"}
  event    {"id": 1, "event": "display", "payload": {...}}
  event    {"id": 1, "event": "done", "ok": true, "durationMs": 12}
  request  {"id": 2, "op": "inspect", "expression": "df"}
  event    {"id": 2, "event": "result", "data": {...} | null}

Other ops: variables, table_rows (a page of a displayed table, with its real
row labels, optionally sorted across every row), view_as (an array drawn as
images when the student asks), matrix_cells, dataset_health (a name and
optionally a target column; handled by pool_health.py next to this file),
clear_variables (remove the student's names without restarting Python),
state (when this console started and how much has run in it), configure,
shutdown.

Displayed DataFrames and arrays are remembered by weak reference only, so
`del df` frees them; a page request for one that is gone says so.

The program's stdout and stderr are the real pipes SPAWN already reads;
only protocol messages travel over the socket. Code runs on the main thread
so a SIGINT (sent by SPAWN on Unix, raised by the reader thread on Windows)
becomes KeyboardInterrupt inside it, even in a blocking time.sleep().
"""

from __future__ import annotations

import ast
import base64
import gc
import io
import json
import math
import os
import queue
import re
import signal
import socket
import struct
import sys
import threading
import time
import traceback
import types
import weakref
import zlib

MAX_TEXT = 10_000
MAX_PREVIEW = 32
MAX_TABLE_ROWS = 200
MAX_VARIABLES = 500
STATS_SAMPLE = 1_000_000
MAX_MATRIX = 60
MAX_THUMBS = 64
THUMB_PX = 96
MAX_CELL_SAMPLES = 200
MAX_RECORDS = 100_000
MAX_TABLES = 20  # displayed tables kept ready for paging
MAX_TABLE_COLUMNS = 200  # columns sent for a table; a wider one says so
MAX_STATS_COLUMNS = 50  # columns that get min/max/mean/std and a missing count
MAX_CELL_TEXT = 300  # characters of one text cell
MAX_KEPT_CELLS = 1_000_000  # cells of plain-Python tables kept for paging
MAX_SORT_ROWS = 2_000_000  # above this a table is not sorted as a whole

CUT_NOTE = f"Text longer than {MAX_CELL_TEXT} characters is cut short here; the value itself is unchanged."

# ── transport ───────────────────────────────────────────────────────────────


class Link:
    def __init__(self, sock: socket.socket) -> None:
        self.sock = sock
        self.lock = threading.Lock()
        self.reader = sock.makefile("r", encoding="utf-8")

    def send(self, message: dict) -> None:
        data = (json.dumps(message, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8")
        with self.lock:
            self.sock.sendall(data)

    def lines(self):
        for line in self.reader:
            line = line.strip()
            if line:
                yield line


def connect() -> Link:
    port = int(os.environ["SPAWN_POOL_PORT"])
    token = os.environ["SPAWN_POOL_TOKEN"]
    sock = socket.create_connection(("127.0.0.1", port), timeout=10)
    sock.settimeout(None)
    sock.sendall((token + "\n").encode("utf-8"))
    return Link(sock)


# ── json safety ─────────────────────────────────────────────────────────────


def jsonable(value):
    """Turn a cell value into something json.dumps accepts."""
    if value is None or isinstance(value, (bool, str)):
        return value
    if isinstance(value, int):
        return value if abs(value) < 2**53 else str(value)
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, bytes):
        return repr(value)
    item = getattr(value, "item", None)
    if callable(item):
        try:
            return jsonable(item())
        except Exception:
            pass
    if hasattr(value, "isoformat"):
        try:
            return value.isoformat()
        except Exception:
            pass
    text = repr(value)
    return text if len(text) <= 200 else text[:197] + "..."


def cell(value, cut: list):
    """A table cell: `jsonable`, with very long text shortened. Appends to
    `cut` when it shortened something, so the table can say so."""
    if isinstance(value, str) and len(value) > MAX_CELL_TEXT:
        cut.append(True)
        return value[:MAX_CELL_TEXT] + "…"
    return jsonable(value)


def finite(x) -> float | None:
    try:
        f = float(x)
    except Exception:
        return None
    return f if math.isfinite(f) else None


# ── displays ────────────────────────────────────────────────────────────────


class Displays:
    """Turns values into protocol payloads. Keeps table refs for paging."""

    def __init__(self) -> None:
        self.tables: dict[str, TableEntry] = {}
        self.table_order: list[str] = []
        self.arrays: dict[str, tuple] = {}
        self.matrices: dict[str, tuple] = {}
        self.namespace: dict = {}
        self.next_ref = 0
        # Refs carry this console's own mark, so a table drawn by an earlier
        # console can never be answered with rows of a different table.
        self.session = f"{os.getpid():x}{int(time.time()) & 0xFFFF:x}"
        self.plot_theme: dict | None = None
        self.mpl_configured = False
        # Refs numbered up to this were dropped by "Clear variables".
        self.cleared_through = 0

    def forget(self) -> None:
        """Drop every remembered table, array and matrix, so the objects
        behind them can be freed. A page request for one of them afterwards
        is told its variable was cleared."""
        self.tables.clear()
        self.table_order.clear()
        self.arrays.clear()
        self.matrices.clear()
        self.cleared_through = self.next_ref

    def lost(self, ref: str, known: bool, what: str) -> dict | None:
        """Why a remembered table or array cannot be read any more, if it cannot."""
        problem = lost(ref, self.session, known, what)
        if problem is not None and problem["status"] == "evicted" and ref_number(ref) <= self.cleared_through:
            return {
                "status": "gone",
                "message": f"This {what} was removed when the Interactive Console's variables were cleared. Run the cell again.",
            }
        return problem

    # matplotlib -------------------------------------------------------------

    def matplotlib(self):
        return sys.modules.get("matplotlib.pyplot")

    def configure_matplotlib(self) -> None:
        mpl = sys.modules.get("matplotlib")
        if mpl is None or self.plot_theme is None:
            return
        t = self.plot_theme
        try:
            from cycler import cycler  # ships with matplotlib

            rc = mpl.rcParams
            rc["figure.facecolor"] = t["background"]
            rc["axes.facecolor"] = t["background"]
            rc["savefig.facecolor"] = t["background"]
            rc["axes.edgecolor"] = t["grid"]
            rc["axes.labelcolor"] = t["foreground"]
            rc["xtick.color"] = t["foreground"]
            rc["ytick.color"] = t["foreground"]
            rc["text.color"] = t["foreground"]
            rc["grid.color"] = t["grid"]
            rc["legend.facecolor"] = t["background"]
            rc["legend.edgecolor"] = t["grid"]
            rc["axes.prop_cycle"] = cycler(color=list(t["series"]))
            rc["figure.dpi"] = 110
            self.mpl_configured = True
        except Exception:
            pass

    def install_show_hook(self) -> None:
        plt = self.matplotlib()
        if plt is None or getattr(plt, "_spawn_hooked", False):
            return

        def show(*_args, **_kwargs):
            self.harvest_figures()

        plt.show = show
        plt._spawn_hooked = True

    def harvest_figures(self) -> list[dict]:
        plt = self.matplotlib()
        if plt is None:
            return []
        out = []
        for num in list(plt.get_fignums()):
            fig = plt.figure(num)
            try:
                out.append(self.figure(fig))
            except Exception as err:
                out.append(text_payload(f"<could not render figure {num}: {err}>"))
            finally:
                plt.close(fig)
        for payload in out:
            EMIT(payload)
        return out

    def figure(self, fig) -> dict:
        buf = io.BytesIO()
        fig.savefig(buf, format="png", bbox_inches="tight", dpi=fig.dpi)
        w, h = fig.get_size_inches()
        title = None
        try:
            axes = fig.get_axes()
            if axes and axes[0].get_title():
                title = axes[0].get_title()
        except Exception:
            pass
        return {
            "kind": "figure",
            "format": "png",
            "data": base64.b64encode(buf.getvalue()).decode("ascii"),
            "width": int(w * fig.dpi),
            "height": int(h * fig.dpi),
            "title": title,
        }

    # dispatch ----------------------------------------------------------------

    def of(self, value) -> dict | None:
        if value is None:
            return None
        mod = type(value).__module__ or ""
        try:
            if mod.startswith("matplotlib") and hasattr(value, "savefig"):
                payload = self.figure(value)
                plt = self.matplotlib()
                if plt is not None:
                    plt.close(value)
                return payload
            if mod.startswith("pandas"):
                if hasattr(value, "columns") and hasattr(value, "dtypes"):
                    return self.crosstab(value) or self.table_pandas(value)
                if hasattr(value, "to_frame"):
                    return self.table_pandas(value)
            if mod.startswith("polars") and hasattr(value, "columns") and hasattr(value, "schema"):
                return self.table_polars(value)
            library = None
            if mod.startswith("numpy") and hasattr(value, "shape") and hasattr(value, "dtype"):
                if getattr(value, "ndim", 0) == 0:
                    return text_payload(repr(value))
                library = "numpy"
            elif mod.startswith("torch") and hasattr(value, "shape") and hasattr(value, "dtype"):
                library = "torch"
            elif mod.startswith("jax") and hasattr(value, "shape") and hasattr(value, "dtype"):
                library = "jax"
            if library is not None:
                shaped = self.by_shape(value, library)
                if shaped is not None:
                    return shaped
                return self.array(value, library)
            if isinstance(value, dict) and value:
                table = self.table_from_mapping(value)
                if table is not None:
                    return table
            if isinstance(value, list) and value and len(value) <= MAX_RECORDS:
                table = self.table_from_records(value)
                if table is not None:
                    return table
            html = getattr(value, "_repr_html_", None)
            if callable(html):
                markup = html()
                if isinstance(markup, str) and markup:
                    return {"kind": "html", "html": markup}
            png = getattr(value, "_repr_png_", None)
            if callable(png):
                data = png()
                if isinstance(data, bytes) and data:
                    return {
                        "kind": "figure",
                        "format": "png",
                        "data": base64.b64encode(data).decode("ascii"),
                        "width": 0,
                        "height": 0,
                        "title": None,
                    }
            svg = getattr(value, "_repr_svg_", None)
            if callable(svg):
                markup = svg()
                if isinstance(markup, str) and markup:
                    return {"kind": "figure", "format": "svg", "data": markup, "width": 0, "height": 0, "title": None}
        except Exception as err:
            return text_payload(f"{safe_repr(value)}\n<display failed: {err}>")
        return text_payload(safe_repr(value))

    # tables ------------------------------------------------------------------

    def remember(self, kind: str, target) -> str:
        if kind != "rows" and self.table_order:
            newest = self.table_order[-1]
            entry = self.tables[newest]
            if entry.kind == kind and entry.get() is target:
                return newest  # the same object shown again needs no second entry
        self.next_ref += 1
        ref = f"t{self.session}-{self.next_ref}"
        self.tables[ref] = TableEntry(kind, target)
        self.table_order.append(ref)
        while len(self.table_order) > MAX_TABLES:
            self.tables.pop(self.table_order.pop(0), None)
        # Row lists are copies this console owns: the newest always stays,
        # older ones only while together they fit the budget.
        kept = 0
        for old in reversed(list(self.table_order)):
            entry = self.tables[old]
            if entry.kind != "rows":
                continue
            kept += entry.strong.cells()
            if kept > MAX_KEPT_CELLS and old != ref:
                self.tables.pop(old, None)
                self.table_order.remove(old)
        return ref

    def table_pandas(self, value) -> dict:
        """A DataFrame, or a Series shown as a one-column table."""
        df = frame_of(value)
        ref = self.remember("pandas", value)
        rows_total, cols_total = int(df.shape[0]), int(df.shape[1])
        sample = df if rows_total <= STATS_SAMPLE else df.iloc[:STATS_SAMPLE]
        notes = table_notes(rows_total, cols_total)
        columns = []
        for i in range(min(cols_total, MAX_TABLE_COLUMNS)):
            col = sample.iloc[:, i]  # by position: column names may repeat
            stats = None
            nulls = None
            if i < MAX_STATS_COLUMNS:
                try:
                    nulls = int(col.isna().sum())
                    if str(col.dtype).startswith(("int", "uint", "float")):
                        stats = {
                            "min": finite(col.min()),
                            "max": finite(col.max()),
                            "mean": finite(col.mean()),
                            "std": finite(col.std()),
                        }
                except Exception:
                    stats = None
            columns.append({"name": str(df.columns[i]), "dtype": str(col.dtype), "nulls": nulls, "stats": stats})
        cut: list = []
        rows, index = self.pandas_page(df, 0, MAX_TABLE_ROWS, None, cut)
        if cut:
            notes.append(CUT_NOTE)
        return {
            "kind": "table",
            "ref": ref,
            "source": "pandas",
            "shape": [rows_total, cols_total],
            "columns": columns,
            "index": index,
            "rows": rows,
            "rowStart": 0,
            "notes": notes,
        }

    def pandas_page(self, df, start: int, count: int, order, cut: list):
        """Rows and their own index labels, in frame order or in `order`."""
        if order is None:
            page = df.iloc[start : start + count, :MAX_TABLE_COLUMNS]
        else:
            page = df.iloc[order[start : start + count], :MAX_TABLE_COLUMNS]
        rows = [[cell(v, cut) for v in row] for row in page.itertuples(index=False, name=None)]
        index = [cell(v, cut) for v in page.index]
        return rows, index

    def table_polars(self, df) -> dict:
        ref = self.remember("polars", df)
        rows_total, cols_total = int(df.height), int(df.width)
        sample = df if rows_total <= STATS_SAMPLE else df.head(STATS_SAMPLE)
        notes = table_notes(rows_total, cols_total)
        columns = []
        for i, (name, dtype) in enumerate(list(df.schema.items())[:MAX_TABLE_COLUMNS]):
            stats = None
            nulls = None
            if i < MAX_STATS_COLUMNS:
                try:
                    col = sample[name]
                    nulls = int(col.null_count())
                    if dtype.is_numeric():
                        stats = {
                            "min": finite(col.min()),
                            "max": finite(col.max()),
                            "mean": finite(col.mean()),
                            "std": finite(col.std()),
                        }
                except Exception:
                    stats = None
            columns.append({"name": str(name), "dtype": str(dtype), "nulls": nulls, "stats": stats})
        cut: list = []
        rows = self.polars_rows(df, 0, MAX_TABLE_ROWS, cut)
        if cut:
            notes.append(CUT_NOTE)
        return {
            "kind": "table",
            "ref": ref,
            "source": "polars",
            "shape": [rows_total, cols_total],
            "columns": columns,
            # polars has no index: the row number is the row's identity.
            "index": list(range(len(rows))),
            "rows": rows,
            "rowStart": 0,
            "notes": notes,
        }

    def polars_rows(self, df, start: int, count: int, cut: list):
        return [[cell(v, cut) for v in row[:MAX_TABLE_COLUMNS]] for row in df.slice(start, count).rows()]

    def table_rows(self, ref: str, start: int, count: int, sort_by=None, descending: bool = False) -> dict:
        """One page of a displayed table: rows with their real labels.

        With `sort_by` (a column position) the page comes from the whole
        table sorted by that column, stably and with empty cells last;
        `sorted` is false, with the reason in `message`, when that could not
        be done. `status` says why there is nothing to read when the table is
        gone: "gone", "evicted" or "restarted".
        """
        start = max(0, start)
        count = max(1, min(count, 1000))
        page = {
            "status": "ok",
            "message": None,
            "rows": [],
            "index": [],
            "rowStart": start,
            "total": 0,
            "sorted": False,
            "notes": [],
        }
        entry = self.tables.get(ref)
        table = entry.get() if entry is not None else None
        problem = self.lost(ref, entry is not None, "table")
        if problem is None and table is None:
            problem = gone("table")
        if problem is not None:
            page.update(problem)
            return page
        column = None if sort_by is None else int(sort_by)
        order = None
        cut: list = []
        if entry.kind == "rows":
            total = len(table.rows)
            page["total"] = total
            if column is not None:
                order, why = self.sorted_positions(entry, column, descending, total, start, lambda: table.order(column, descending))
                if order is None:
                    page["message"] = why
                    return page
            picked = range(start, min(start + count, total)) if order is None else order[start : start + count]
            page["rows"] = [table.rows[i] for i in picked]
            page["index"] = [table.index[i] for i in picked]
        elif entry.kind == "polars":
            page["total"] = int(table.height)
            if column is not None:
                page["message"] = "Sorting every row of a polars table is not available yet."
                return page
            page["rows"] = self.polars_rows(table, start, count, cut)
            page["index"] = list(range(start, start + len(page["rows"])))
        else:
            df = frame_of(table)
            total = int(df.shape[0])
            page["total"] = total
            if column is not None:
                order, why = self.sorted_positions(entry, column, descending, total, start, lambda: pandas_order(df, column, descending))
                if order is None:
                    page["message"] = why
                    return page
            page["rows"], page["index"] = self.pandas_page(df, start, count, order, cut)
        page["sorted"] = column is not None
        if cut:
            page["notes"].append(CUT_NOTE)
        return page

    def sorted_positions(self, entry, column: int, descending: bool, total: int, start: int, compute):
        """(row positions in sorted order, None) or (None, why not). The order
        is worked out again for every first page, so a sort never shows what
        the table held before it was last changed; later pages reuse it."""
        key = (column, bool(descending), total)
        if start > 0 and entry.sorted_by == key and entry.positions is not None:
            return entry.positions, None
        entry.sorted_by, entry.positions = None, None
        if total > MAX_SORT_ROWS:
            return None, f"Sorting every row is limited to tables of up to {MAX_SORT_ROWS:,} rows."
        try:
            positions = compute()
        except Exception:
            positions = None
        if positions is None:
            return None, "This column mixes kinds of values that cannot be put in one order."
        entry.sorted_by, entry.positions = key, positions
        return positions, None

    # plain-Python tables ----------------------------------------------------

    def table_from_mapping(self, value: dict) -> dict | None:
        """dict-of-dicts (sklearn's classification_report) or dict of scalars."""
        items = list(value.items())
        if all(isinstance(v, dict) for _, v in items):
            columns: list = []
            for _, inner in items:
                for k in inner:
                    if k not in columns:
                        columns.append(k)
            if not columns or not all(is_scalar(x) for _, inner in items for x in inner.values()):
                return None
            rows = [[jsonable(inner.get(c)) for c in columns] for _, inner in items]
            return self.rows_table([str(k) for k, _ in items], [str(c) for c in columns], rows)
        if all(is_scalar(v) for _, v in items):
            rows = [[jsonable(k), jsonable(v)] for k, v in items]
            return self.rows_table(list(range(len(rows))), ["key", "value"], rows)
        return None

    def table_from_records(self, value: list) -> dict | None:
        """A list of dicts sharing keys, i.e. records."""
        if not all(isinstance(r, dict) for r in value):
            return None
        columns: list = []
        for r in value:
            for k in r:
                if k not in columns:
                    columns.append(k)
        if not columns or not all(is_scalar(x) for r in value for x in r.values()):
            return None
        rows = [[jsonable(r.get(c)) for c in columns] for r in value]
        return self.rows_table(list(range(len(rows))), [str(c) for c in columns], rows)

    def rows_table(self, index: list, columns: list, rows: list) -> dict:
        cols_total = len(columns)
        notes = table_notes(len(rows), cols_total)
        cut: list = []
        columns = columns[:MAX_TABLE_COLUMNS]
        rows = [[cell(v, cut) for v in r[:MAX_TABLE_COLUMNS]] for r in rows]
        index = [cell(jsonable(i), cut) for i in index]
        if cut:
            notes.append(CUT_NOTE)
        ref = self.remember("rows", RowsTable(rows, index))
        cols = []
        for i, name in enumerate(columns):
            col = [r[i] for r in rows]
            kinds = {type(v).__name__ for v in col if v is not None}
            dtype = kinds.pop() if len(kinds) == 1 else ("mixed" if kinds else "null")
            stats = None
            nulls = None
            if i < MAX_STATS_COLUMNS:
                nums = [v for v in col if isinstance(v, (int, float)) and not isinstance(v, bool)]
                nulls = sum(1 for v in col if v is None)
                if nums and len(nums) == len(col) - nulls:
                    mean = sum(nums) / len(nums)
                    var = sum((x - mean) ** 2 for x in nums) / len(nums)
                    stats = {"min": min(nums), "max": max(nums), "mean": mean, "std": math.sqrt(var)}
            cols.append({"name": name, "dtype": dtype, "nulls": nulls, "stats": stats})
        return {
            "kind": "table",
            "ref": ref,
            "source": "other",
            "shape": [len(rows), cols_total],
            "columns": cols,
            "index": index[:MAX_TABLE_ROWS],
            "rows": rows[:MAX_TABLE_ROWS],
            "rowStart": 0,
            "notes": notes,
        }

    # shape recognition ------------------------------------------------------
    #
    # A shape alone is a guess. A square array of whole numbers may be a
    # confusion matrix, an adjacency matrix or a small picture; three axes
    # may be images or a stack of anything. So the plain array (or table) is
    # shown unless something else supports the reading, the supported reading
    # says what it rests on, and either way the other view is one click away.

    def by_shape(self, value, library: str) -> dict | None:
        """The view the evidence supports, or None for the plain array."""
        arr = to_numpy(value, library)
        if arr is None:
            return None
        if is_confusion(arr):
            pair = self.find_samples(whole(arr))
            matrix = self.matrix(arr, None, pair)
            neutral = self.array(value, library)
            if pair is not None and has_label_name(pair):
                matrix["because"] = pair_reason(pair)
                matrix["neutral"] = neutral
                return matrix
            neutral["asMatrix"] = matrix
            return neutral
        layout = image_layout(arr.shape)
        if layout is not None:
            why = image_evidence(arr, layout)
            neutral = self.array(value, library)
            if why is not None:
                images = self.images(arr, layout, library)
                images["because"] = why
                images["neutral"] = neutral
                return images
            neutral["imagesRef"] = self.remember_array(value, library)
            return neutral
        return None

    def crosstab(self, df) -> dict | None:
        """A square DataFrame of counts with the same labels both ways: the
        matrix when a pd.crosstab or matching label lists support it, else
        the table with the matrix on offer. None when it is neither."""
        n = int(df.shape[0])
        if df.shape[0] != df.shape[1] or not 2 <= n <= MAX_MATRIX:
            return None
        labels = crosstab_labels(df)
        if labels is None:
            return None
        arr = df.to_numpy()
        if not is_confusion(arr):
            return None
        pair = self.find_samples(whole(arr))
        matrix = self.matrix(arr, labels, pair)
        table = self.table_pandas(df)
        why = None
        if pair is not None and has_label_name(pair):
            why = pair_reason(pair)
        elif df.index.name is not None and df.columns.name is not None:
            why = (
                f"its rows ({df.index.name}) and columns ({df.columns.name}) carry the same labels, "
                "the way pd.crosstab lays out true classes against predicted ones"
            )
        if why is None:
            table["asMatrix"] = matrix
            return table
        matrix["because"] = why
        matrix["neutral"] = table
        return matrix

    def remember_array(self, value, library: str) -> str | None:
        """A weak handle on an array, so `view_as` can draw it another way."""
        try:
            weak = weakref.ref(value)
        except TypeError:
            return None
        self.next_ref += 1
        ref = f"a{self.session}-{self.next_ref}"
        self.arrays[ref] = (weak, library)
        while len(self.arrays) > MAX_TABLES:
            self.arrays.pop(next(iter(self.arrays)))
        return ref

    def view_as(self, ref: str, view: str) -> dict:
        """An array the student asked to see as images."""
        known = self.arrays.get(ref)
        problem = self.lost(ref, known is not None, "array")
        if problem is not None:
            return problem
        value = known[0]()
        if value is None:
            return gone("array")
        arr = to_numpy(value, known[1])
        layout = image_layout(arr.shape) if arr is not None else None
        if view != "images" or layout is None:
            return {"status": "error", "message": "This array cannot be drawn that way."}
        return {"status": "ok", "message": None, "payload": self.images(arr, layout, known[1])}

    def matrix(self, arr, labels, pair) -> dict:
        """`pair` is what `find_samples` returned: the label lists these
        counts come from, when the namespace holds them."""
        m = whole(arr)
        n = int(m.shape[0])
        row_totals = m.sum(axis=1)
        col_totals = m.sum(axis=0)
        per_class = []
        for i in range(n):
            tp = int(m[i, i])
            precision = tp / int(col_totals[i]) if col_totals[i] > 0 else None
            recall = tp / int(row_totals[i]) if row_totals[i] > 0 else None
            f1 = (
                2 * precision * recall / (precision + recall)
                if precision is not None and recall is not None and (precision + recall) > 0
                else None
            )
            per_class.append(
                {"precision": precision, "recall": recall, "f1": f1, "support": int(row_totals[i])}
            )
        self.next_ref += 1
        ref = f"m{self.session}-{self.next_ref}"
        if pair is not None:
            self.matrices[ref] = (pair[1], pair[3])
            while len(self.matrices) > MAX_TABLES:
                self.matrices.pop(next(iter(self.matrices)))
        return {
            "kind": "matrix",
            "role": "confusion",
            "ref": ref,
            "labels": [str(x) for x in labels] if labels is not None else None,
            "values": m.tolist(),
            "rowTotals": [int(x) for x in row_totals],
            "colTotals": [int(x) for x in col_totals],
            "perClass": per_class,
            "samples": pair is not None,
        }

    def find_samples(self, m):
        """Two label lists in the namespace whose confusion matrix is m, as
        (name, true labels, name, predicted labels); None when there are none."""
        import numpy as np

        n = int(m.shape[0])
        total = int(m.sum())
        candidates = []
        for name, value in list(self.namespace.items()):
            if name.startswith("_"):
                continue
            arr = label_vector(value)
            if arr is None or arr.size != total:
                continue  # every sample is counted once, so the lengths must agree
            if arr.min() < 0 or arr.max() >= n:
                continue
            candidates.append((name, arr))
            if len(candidates) >= 20:
                break
        for name_a, a in candidates:
            for name_b, b in candidates:
                if a is b:
                    continue
                cm = np.bincount(a * n + b, minlength=n * n).reshape(n, n)
                if np.array_equal(cm, m):
                    return (name_a, a, name_b, b)
        return None

    def matrix_cells(self, ref: str, row: int, col: int) -> list:
        import numpy as np

        pair = self.matrices.get(ref)
        if pair is None:
            return []
        a, b = pair
        idx = np.nonzero((a == row) & (b == col))[0]
        return [int(i) for i in idx[:MAX_CELL_SAMPLES]]

    def images(self, arr, layout: str, library: str) -> dict:
        import numpy as np

        shape = [int(s) for s in arr.shape]
        dtype = str(arr.dtype)
        if layout == "NCHW":
            batch = np.transpose(arr, (0, 2, 3, 1))
        elif layout == "NHWC":
            batch = arr
        elif layout == "CHW":
            batch = np.transpose(arr, (1, 2, 0))[None]
        elif layout == "HWC":
            batch = arr[None]
        else:  # NHW
            batch = arr[..., None]
        count = int(batch.shape[0])
        finite_vals = batch[np.isfinite(batch)] if batch.dtype.kind == "f" else batch
        value_range = None
        if finite_vals.size:
            value_range = [finite(finite_vals.min()), finite(finite_vals.max())]
        thumbs = []
        normalized = False
        stride = max(1, math.ceil(max(batch.shape[1], batch.shape[2]) / THUMB_PX))
        for i in range(min(count, MAX_THUMBS)):
            img = batch[i, ::stride, ::stride, :]
            pixels, was_normalized = to_uint8(img)
            normalized = normalized or was_normalized
            thumbs.append(base64.b64encode(png_bytes(pixels)).decode("ascii"))
        return {
            "kind": "images",
            "library": library,
            "count": count,
            "shape": shape,
            "layout": layout,
            "dtype": dtype.replace("torch.", ""),
            "thumbs": thumbs,
            "thumbSize": [int(math.ceil(batch.shape[2] / stride)), int(math.ceil(batch.shape[1] / stride))],
            "valueRange": value_range,
            "normalized": normalized,
        }

    # arrays ------------------------------------------------------------------

    def array(self, value, library: str) -> dict:
        shape = [int(s) for s in value.shape]
        dtype = str(value.dtype).replace("torch.", "")
        device = None
        requires_grad = None
        if library == "torch":
            device = str(value.device)
            requires_grad = bool(getattr(value, "requires_grad", False))
            value = value.detach()
            if value.is_sparse:
                value = value.to_dense()
            value = value.cpu()
            arr = value.numpy() if hasattr(value, "numpy") else None
            if arr is None or str(arr.dtype).startswith(("bfloat", "complex")):
                arr = value.float().numpy()
        elif library == "jax":
            import numpy as np  # jax depends on numpy

            arr = np.asarray(value)
            try:
                device = str(list(value.devices())[0])
            except Exception:
                device = None
        else:
            arr = value

        preview, axes = self.array_preview(arr)
        return {
            "kind": "array",
            "library": library,
            "shape": shape,
            "dtype": dtype,
            "device": device,
            "requiresGrad": requires_grad,
            "stats": self.array_stats(arr),
            "preview": preview,
            "previewAxes": axes,
        }

    def array_stats(self, arr) -> dict | None:
        import numpy as np

        try:
            if arr.size == 0 or not np.issubdtype(arr.dtype, np.number) and arr.dtype != bool:
                return None
            flat = arr.reshape(-1)
            if flat.size > STATS_SAMPLE:
                step = flat.size // STATS_SAMPLE
                flat = flat[::step]
            f = flat.astype("float64", copy=False)
            nans = int(np.isnan(f).sum())
            if nans == flat.size:
                return {"min": None, "max": None, "mean": None, "std": None, "nans": nans}
            return {
                "min": finite(np.nanmin(f)),
                "max": finite(np.nanmax(f)),
                "mean": finite(np.nanmean(f)),
                "std": finite(np.nanstd(f)),
                "nans": nans,
            }
        except Exception:
            return None

    def array_preview(self, arr):
        """A 2D window of at most 32x32 over the first two axes longer than 1."""
        import numpy as np

        try:
            if arr.ndim == 0:
                return [[jsonable(arr.item())]], None
            axes = [i for i, n in enumerate(arr.shape) if n > 1]
            if arr.ndim == 1:
                view = arr.reshape(1, -1)
                picked = [0, 0]
            elif len(axes) >= 2:
                a, b = axes[0], axes[1]
                index = [0] * arr.ndim
                index[a] = slice(None)
                index[b] = slice(None)
                view = arr[tuple(index)]
                picked = [a, b]
            else:
                view = arr.reshape(1, -1)
                picked = [axes[0] if axes else 0, axes[0] if axes else 0]
            r = max(1, math.ceil(view.shape[0] / MAX_PREVIEW))
            c = max(1, math.ceil(view.shape[1] / MAX_PREVIEW))
            view = view[::r, ::c]
            if not np.issubdtype(view.dtype, np.number) and view.dtype != bool:
                return [[jsonable(v) for v in row] for row in view.tolist()], picked
            f = view.astype("float64", copy=False)
            return [[finite(v) for v in row] for row in f.tolist()], picked
        except Exception:
            return [], None


class RowsTable:
    """Rows already turned into JSON cells, with their row labels; paged
    like a DataFrame."""

    def __init__(self, rows: list, index: list) -> None:
        self.rows = rows
        self.index = index

    def cells(self) -> int:
        return len(self.rows) * (len(self.rows[0]) if self.rows else 0)

    def order(self, column: int, descending: bool) -> list | None:
        """Row positions sorted by one column: numbers before text, empty
        cells last either way, ties in their original order."""
        if not self.rows or not 0 <= column < len(self.rows[0]):
            return None

        def key(i: int):
            v = self.rows[i][column]
            return (0, v, "") if isinstance(v, (bool, int, float)) else (1, 0, str(v))

        present = [i for i, r in enumerate(self.rows) if r[column] is not None]
        empty = [i for i, r in enumerate(self.rows) if r[column] is None]
        present.sort(key=key, reverse=descending)
        return present + empty


class TableEntry:
    """What paging a displayed table needs. A DataFrame is held by weak
    reference, so `del df` frees it; a list of rows is ours and held outright."""

    def __init__(self, kind: str, target) -> None:
        self.kind = kind  # "pandas" | "polars" | "rows"
        self.strong = None
        self.weak = None
        self.sorted_by: tuple | None = None  # (column, descending, row count)
        self.positions = None
        if kind == "rows":
            self.strong = target
            return
        try:
            self.weak = weakref.ref(target)
        except TypeError:
            self.strong = target  # cannot be weakly referenced: keep it, as before

    def get(self):
        return self.strong if self.weak is None else self.weak()


def lost(ref: str, session: str, known: bool, what: str) -> dict | None:
    """Why a remembered table or array cannot be read any more, if it cannot."""
    if not ref.startswith(("t", "a")) or not ref[1:].startswith(f"{session}-"):
        return {
            "status": "restarted",
            "message": f"This {what} is from an earlier run of the Interactive Console, which has restarted since. Run the cell again.",
        }
    if not known:
        return {
            "status": "evicted",
            "message": f"The Interactive Console keeps only its {MAX_TABLES} most recent {what}s ready. Run the cell again.",
        }
    return None


def ref_number(ref: str) -> int:
    """The counter at the end of a table or array ref; 0 when there is none."""
    tail = ref.rpartition("-")[2]
    return int(tail) if tail.isdigit() else 0


def gone(what: str) -> dict:
    return {"status": "gone", "message": f"This {what} is no longer in memory; run the cell again."}


def whole(arr):
    import numpy as np

    return np.rint(arr).astype("int64")


def is_scalar(x) -> bool:
    if x is None or isinstance(x, (bool, int, float, str)):
        return True
    return callable(getattr(x, "item", None)) and not hasattr(x, "shape") or (
        hasattr(x, "shape") and getattr(x, "ndim", 1) == 0
    )


def to_numpy(value, library: str):
    try:
        if library == "torch":
            t = value.detach()
            if t.is_sparse:
                t = t.to_dense()
            t = t.cpu()
            try:
                return t.numpy()
            except Exception:
                return t.float().numpy()
        if library == "jax":
            import numpy as np

            return np.asarray(value)
        return value
    except Exception:
        return None


def is_confusion(arr) -> bool:
    """Square, 2..60 wide, non-negative whole numbers: a confusion matrix."""
    import numpy as np

    if getattr(arr, "ndim", 0) != 2 or arr.shape[0] != arr.shape[1]:
        return False
    if not 2 <= arr.shape[0] <= MAX_MATRIX:
        return False
    if arr.dtype.kind in "iu":
        return bool((arr >= 0).all())
    if arr.dtype.kind == "f":
        return bool(np.isfinite(arr).all() and (arr >= 0).all() and (arr == np.rint(arr)).all())
    return False


LABEL_NAME = re.compile(r"(^|_)y(_|\d|$)|true|truth|pred|label|target|actual|class|hat|gold|expect", re.I)


def has_label_name(pair) -> bool:
    """Whether either list is named the way class labels usually are. Equal
    counts alone also fit the two ends of a graph's edges, say."""
    return bool(LABEL_NAME.search(pair[0]) or LABEL_NAME.search(pair[2]))


def pair_reason(pair) -> str:
    return (
        f"{pair[0]} and {pair[2]} in your variables give exactly these counts, "
        f"reading {pair[0]} as the true class (rows) and {pair[2]} as the prediction (columns)"
    )


def image_evidence(arr, layout: str) -> str | None:
    """What besides the bare shape says these are images, if anything."""
    shape = tuple(int(s) for s in arr.shape)
    if len(shape) == 4:
        return f"its shape {shape} is the usual layout of a batch of images ({', '.join(layout)})"
    if str(arr.dtype) == "uint8":
        return f"it holds uint8 values, the usual type for pixels, in an image-like shape {shape}"
    return None


def frame_of(value):
    """The DataFrame to page: the value itself, or a Series as one column."""
    return value if hasattr(value, "columns") else value.to_frame()


def pandas_order(df, column: int, descending: bool):
    """Row positions of the whole frame sorted by one column."""
    if not 0 <= column < df.shape[1]:
        return None
    values = df.iloc[:, column].reset_index(drop=True)
    return values.sort_values(ascending=not descending, kind="stable", na_position="last").index.to_numpy()


def table_notes(rows: int, cols: int) -> list:
    """What a big table leaves out, in words the table shows beneath itself."""
    notes = []
    if cols > MAX_TABLE_COLUMNS:
        notes.append(f"Showing the first {MAX_TABLE_COLUMNS} of {cols:,} columns.")
    if cols > MAX_STATS_COLUMNS:
        notes.append(f"Statistics and missing counts are worked out for the first {MAX_STATS_COLUMNS} columns only.")
    if rows > STATS_SAMPLE:
        notes.append(f"Statistics and missing counts use the first {STATS_SAMPLE:,} rows.")
    return notes


def crosstab_labels(df):
    """Index and columns that are the same labels, as a pd.crosstab makes."""
    try:
        rows = [str(x) for x in df.index]
        cols = [str(x) for x in df.columns]
    except Exception:
        return None
    return rows if rows == cols else None


def label_vector(value):
    """A 1D vector of class ids, as numpy int64, or None."""
    import numpy as np

    try:
        mod = type(value).__module__ or ""
        if isinstance(value, (list, tuple)):
            if not value or len(value) > STATS_SAMPLE or not all(isinstance(v, int) and not isinstance(v, bool) for v in value):
                return None
            return np.asarray(value, dtype="int64")
        if mod.startswith("torch"):
            value = value.detach().cpu().numpy()
        elif mod.startswith("pandas") and hasattr(value, "to_numpy") and not hasattr(value, "columns"):
            value = value.to_numpy()
        if not hasattr(value, "ndim") or value.ndim != 1 or value.size == 0 or value.size > STATS_SAMPLE:
            return None
        if value.dtype.kind not in "iub":
            return None
        return value.astype("int64")
    except Exception:
        return None


def image_layout(shape) -> str | None:
    """Which image layout a shape is, if any; H and W must be at least 4."""
    dims = [int(s) for s in shape]
    if len(dims) == 4:
        n, a, b, c = dims
        if n >= 1 and a in (1, 3, 4) and b >= 4 and c >= 4:
            return "NCHW"
        if n >= 1 and c in (1, 3, 4) and a >= 4 and b >= 4:
            return "NHWC"
    if len(dims) == 3:
        a, b, c = dims
        if a in (1, 3, 4) and b >= 4 and c >= 4:
            return "CHW"
        if c in (1, 3, 4) and a >= 4 and b >= 4:
            return "HWC"
        if a >= 1 and b >= 4 and c >= 4:
            return "NHW"
    return None


def to_uint8(img):
    """HxWxC → uint8 pixels; returns (pixels, normalized)."""
    import numpy as np

    if img.dtype == np.uint8:
        return img, False
    f = img.astype("float64")
    finite_mask = np.isfinite(f)
    f = np.where(finite_mask, f, 0.0)
    lo = float(f.min()) if f.size else 0.0
    hi = float(f.max()) if f.size else 0.0
    if img.dtype.kind == "f" and lo >= 0.0 and hi <= 1.0:
        return (f * 255.0).round().astype("uint8"), False
    if lo >= 0.0 and hi <= 255.0:
        return f.round().astype("uint8"), False
    span = hi - lo
    scaled = (f - lo) / span * 255.0 if span > 0 else np.zeros_like(f)
    return scaled.round().astype("uint8"), True


def png_bytes(pixels) -> bytes:
    """Encode HxWxC uint8 (C in 1, 3, 4) as PNG with only the stdlib."""
    h, w, c = pixels.shape
    color_type = {1: 0, 3: 2, 4: 6}[c]
    raw = b"".join(b"\x00" + pixels[y].tobytes() for y in range(h))

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    header = struct.pack(">IIBBBBB", w, h, 8, color_type, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(raw, 6))
        + chunk(b"IEND", b"")
    )


def text_payload(text: str) -> dict:
    if len(text) > MAX_TEXT:
        text = text[:MAX_TEXT] + f"\n… [{len(text) - MAX_TEXT} more characters]"
    return {"kind": "text", "text": text}


def safe_repr(value) -> str:
    try:
        return repr(value)
    except Exception as err:
        return f"<{type(value).__name__}: repr failed: {err}>"


def torch_device(value) -> str | None:
    """`cpu`, `cuda` or `mps` for a torch tensor or module; None for anything else.

    Only looks when the user has already imported torch, so asking never
    imports it. A module's device is that of its first parameter.
    """
    torch = sys.modules.get("torch")
    if torch is None:
        return None
    try:
        tensor_type = getattr(torch, "Tensor", None)
        if tensor_type is not None and isinstance(value, tensor_type):
            return str(value.device.type)
        module_type = getattr(getattr(torch, "nn", None), "Module", None)
        if module_type is not None and isinstance(value, module_type):
            first = next(iter(value.parameters()), None)
            return None if first is None else str(first.device.type)
    except Exception:
        return None
    return None


def torch_module_info(value) -> tuple[int, int] | None:
    """(parameter count, parameter bytes) for a torch nn.Module, else None."""
    torch = sys.modules.get("torch")
    module_type = getattr(getattr(torch, "nn", None), "Module", None) if torch else None
    if module_type is None or not isinstance(value, module_type):
        return None
    try:
        count = 0
        nbytes = 0
        for p in value.parameters():
            n = int(p.numel())
            count += n
            nbytes += n * int(p.element_size())
        return count, nbytes
    except Exception:
        return None


def frame_bytes(value) -> int | None:
    """Memory a DataFrame holds, when the library can say cheaply."""
    try:
        if hasattr(value, "memory_usage"):
            return int(value.memory_usage().sum())  # pandas: O(columns) without deep=True
        if hasattr(value, "estimated_size"):
            return int(value.estimated_size())  # polars
    except Exception:
        return None
    return None


# ── the namespace and execution ─────────────────────────────────────────────


class Pool:
    def __init__(self, link: Link) -> None:
        self.link = link
        self.displays = Displays()
        self.namespace: dict = {"__name__": "__main__", "__builtins__": self.builtins()}
        self.displays.namespace = self.namespace
        self.current_id: int | None = None
        self.changed: set[str] = set()
        self.main_thread = threading.get_ident()
        self.interruptible = False
        self.inspected = None
        self.started = time.time()
        self.exec_count = 0

    def builtins(self) -> dict:
        """A builtins copy whose __import__ notices matplotlib arriving."""
        real = __builtins__ if isinstance(__builtins__, dict) else __builtins__.__dict__
        table = dict(real)
        real_import = table["__import__"]

        def spawn_import(name, *args, **kwargs):
            module = real_import(name, *args, **kwargs)
            if "matplotlib.pyplot" in sys.modules and not getattr(sys.modules["matplotlib.pyplot"], "_spawn_hooked", False):
                self.displays.configure_matplotlib()
                self.displays.install_show_hook()
            return module

        table["__import__"] = spawn_import
        return table

    def interrupt(self) -> None:
        """Ask the main thread to stop the running cell (called from the
        reader thread). Goes through SIGINT and `on_sigint`, the same path a
        real SIGINT from SPAWN takes, so the two can never add up to two
        KeyboardInterrupts for one press."""
        if self.current_id is None:
            return
        if os.name == "nt":
            # SPAWN cannot send SIGINT on Windows. Raising it here runs the
            # handler and also sets the event that wakes a blocking sleep.
            signal.raise_signal(signal.SIGINT)
            return
        signal.pthread_kill(self.main_thread, signal.SIGINT)

    def on_sigint(self, *_args) -> None:
        """SIGINT handler. Only a cell that is actually running may be
        interrupted, and only once: an interrupt that arrives while idle, or
        while a finished cell's results are being sent, must not be raised
        into the kernel's own code. That is what used to leave the console
        "busy" for ever, or kill it along with every variable."""
        if not self.interruptible:
            return
        self.interruptible = False
        raise KeyboardInterrupt

    # protocol out ------------------------------------------------------------

    def emit_display(self, payload: dict | None) -> None:
        if payload is None or self.current_id is None:
            return
        sys.stdout.flush()
        sys.stderr.flush()
        self.link.send({"id": self.current_id, "event": "display", "payload": payload})

    # execution ---------------------------------------------------------------

    def exec(self, req: dict) -> None:
        self.current_id = req["id"]
        code = req.get("code", "")
        file = req.get("file") or "<pool>"
        start = int(req.get("startLine") or 1)
        self.namespace["__file__"] = file
        self.enter_working_directory(req.get("cwd"), file)
        before = time.perf_counter()
        ok = True
        try:
            self.displays.configure_matplotlib()
            self.displays.install_show_hook()
            self.interruptible = True
            self.run(code, file, start)
            self.interruptible = False
        except KeyboardInterrupt:
            self.interruptible = False
            ok = False
            self.emit_display({"kind": "error", "type": "KeyboardInterrupt", "message": "interrupted", "traceback": "KeyboardInterrupt: interrupted by SPAWN"})
        except BaseException as err:  # noqa: BLE001 - anything the code raised
            self.interruptible = False
            ok = False
            self.emit_display(self.error_payload(err))
        finally:
            self.interruptible = False
            try:
                self.displays.install_show_hook()
                self.displays.harvest_figures()
            except BaseException:  # noqa: BLE001 - `done` must always be sent
                pass
            sys.stdout.flush()
            sys.stderr.flush()
            self.exec_count += 1
            self.link.send(
                {
                    "id": req["id"],
                    "event": "done",
                    "ok": ok,
                    "durationMs": int((time.perf_counter() - before) * 1000),
                }
            )
            self.current_id = None

    def enter_working_directory(self, cwd, file: str) -> None:
        """Match `python file.py`: chdir to the requested folder and put the
        file's folder first on sys.path (replacing our previous entry)."""
        if cwd:
            try:
                if os.path.realpath(os.getcwd()) != os.path.realpath(cwd):
                    os.chdir(cwd)
            except OSError:
                pass
        folder = os.path.dirname(file) if file and not file.startswith("<") else None
        previous = getattr(self, "_path_entry", None)
        if previous is not None and previous in sys.path:
            sys.path.remove(previous)
        self._path_entry = None
        if folder:
            sys.path.insert(0, folder)
            self._path_entry = folder

    def run(self, code: str, file: str, start: int) -> None:
        try:
            tree = ast.parse(code, filename=file)
        except SyntaxError as err:
            # The cell is parsed on its own, so Python counts lines from the
            # top of the cell. Report the line in the file instead.
            if start > 1 and err.lineno is not None:
                err.lineno += start - 1
                end = getattr(err, "end_lineno", None)
                if end is not None:
                    err.end_lineno = end + start - 1
            raise
        if start > 1:
            ast.increment_lineno(tree, start - 1)
        keys_before = set(self.namespace)
        last_stmt = tree.body[-1] if tree.body else None
        # A triple-quoted string as the first statement is a docstring, not
        # a value to echo; a plain 'text' at the end of a cell still echoes.
        is_docstring = (
            len(tree.body) == 1
            and isinstance(last_stmt, ast.Expr)
            and isinstance(last_stmt.value, ast.Constant)
            and isinstance(last_stmt.value.value, str)
            and (ast.get_source_segment(code, last_stmt) or "").lstrip()[:3] in ('"""', "\'\'\'")
        )
        if isinstance(last_stmt, ast.Expr) and not is_docstring:
            last = tree.body.pop()
            if tree.body:
                exec(compile(tree, file, "exec"), self.namespace)
            expr = ast.Expression(last.value)
            ast.copy_location(expr, last)
            value = eval(compile(expr, file, "eval"), self.namespace)
            self.namespace["_"] = value
            self.emit_display(self.displays.of(value))
        else:
            exec(compile(tree, file, "exec"), self.namespace)
        self.changed = set(self.namespace) - keys_before

    def error_payload(self, err: BaseException) -> dict:
        # Leave the pool's own frames (this file) out of what the user sees.
        entries = [
            entry
            for entry in traceback.extract_tb(err.__traceback__)
            if entry.filename != __file__
        ]
        # A syntax error stopped the code from being read at all: the only
        # frames are Python's own parser (ast.py), which is no place to send
        # anyone. The error itself names the file and line.
        if isinstance(err, SyntaxError) and not any(e.filename == err.filename for e in entries):
            entries = []
        text = "".join(
            ["Traceback (most recent call last):\n"]
            + traceback.format_list(entries)
            + traceback.format_exception_only(type(err), err)
        )
        return {
            "kind": "error",
            "type": type(err).__name__,
            "message": str(err),
            "traceback": text,
        }

    # queries -----------------------------------------------------------------

    def inspect(self, expression: str) -> dict | None:
        """Only dotted names: looking at something must not run code."""
        parts = expression.strip().split(".")
        if not parts or not all(p.isidentifier() for p in parts):
            return None
        if parts[0] not in self.namespace:
            return None
        value = self.namespace[parts[0]]
        for attr in parts[1:]:
            try:
                value = getattr(value, attr)
            except Exception:
                return None
        # `df.price` is a new object on every look. Hold the latest one so the
        # table drawn from it can still be paged; one value, replaced each time.
        self.inspected = value if len(parts) > 1 else None
        return self.displays.of(value)

    def dataset_health(self, name: str, target=None) -> dict | None:
        """Plain-language checks on a DataFrame or 2-D array by name; the
        work lives in pool_health.py, written beside this file. `target` is
        the student's choice of target column, False for none, None to guess."""
        if not name.isidentifier() or name not in self.namespace:
            return None
        health = getattr(self, "_health", None)
        if health is None:
            import importlib.util

            path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pool_health.py")
            spec = importlib.util.spec_from_file_location("spawn_pool_health", path)
            if spec is None or spec.loader is None:
                return None
            health = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(health)
            self._health = health
        return health.dataset_health(self.namespace[name], target)

    def clear_variables(self) -> dict:
        """Remove every name the student's code made, without restarting.

        Everything that does not start with two underscores goes: variables,
        functions, classes, the names of imported modules, and `_`. The
        modules themselves stay loaded in `sys.modules`, and whatever was
        changed inside them (random seeds, plot styles) stays changed; only a
        restart undoes that, and SPAWN says so before it asks for this.
        """
        names = [name for name in self.namespace if not name.startswith("__")]
        for name in names:
            del self.namespace[name]
        self.changed = set()
        self.inspected = None
        self.displays.forget()
        gc.collect()
        return {"cleared": len(names)}

    def state(self) -> dict:
        """When this console started and how much has run in it."""
        return {
            "started": self.started,
            "execCount": self.exec_count,
            "python": sys.version.split()[0],
            "executable": sys.executable,
            "cwd": os.getcwd(),
        }

    def variables(self) -> list[dict]:
        out = []
        for name, value in list(self.namespace.items()):
            if name.startswith("_") or isinstance(value, (types.ModuleType, type)):
                continue
            if isinstance(value, (types.FunctionType, types.BuiltinFunctionType)):
                continue
            out.append(self.variable_info(name, value))
            if len(out) >= MAX_VARIABLES:
                break
        return out

    def variable_info(self, name: str, value) -> dict:
        kind = type(value).__name__
        shape = None
        dtype = None
        size = None
        summary = ""
        module = torch_module_info(value)
        try:
            if hasattr(value, "shape") and hasattr(value, "dtype"):
                shape = [int(s) for s in value.shape]
                dtype = str(value.dtype).replace("torch.", "")
                summary = f"{tuple(shape)} {dtype}"
                nbytes = getattr(value, "nbytes", None)
                if isinstance(nbytes, int):
                    size = nbytes
                elif hasattr(value, "element_size") and hasattr(value, "numel"):
                    size = int(value.element_size() * value.numel())
                if not shape and hasattr(value, "item"):
                    # A 0-d array or tensor is one number: show it.
                    summary = f"{safe_repr(value.item())} {dtype}"
            elif hasattr(value, "columns") and hasattr(value, "shape"):
                shape = [int(s) for s in value.shape]
                summary = f"{kind} {shape[0]}×{shape[1]}"
                size = frame_bytes(value)
            elif isinstance(value, (list, tuple, set, dict, str, bytes)):
                summary = f"{kind}[{len(value)}]"
                if isinstance(value, str):
                    summary = safe_repr(value)[:80]
            elif module is not None:
                summary = f"{kind} · {module[0]:,} params"
                size = module[1]
            else:
                summary = safe_repr(value)
                if "\n" in summary or re.match(r"<.* at 0x[0-9a-fA-F]+>$", summary):
                    summary = kind  # a long or anonymous repr: the class name says more
        except Exception:
            summary = kind
        if len(summary) > 80:
            summary = summary[:77] + "..."
        return {
            "name": name,
            "type": kind,
            "summary": summary,
            "shape": shape,
            "dtype": dtype,
            "size": size,
            "device": torch_device(value),
            "changed": name in self.changed,
        }


# ── main loop ───────────────────────────────────────────────────────────────

EMIT = lambda payload: None  # noqa: E731 - rebound once the pool exists


def main() -> None:
    global EMIT
    link = connect()
    pool = Pool(link)
    EMIT = pool.emit_display
    requests: queue.Queue = queue.Queue()

    def reader() -> None:
        try:
            for line in link.lines():
                try:
                    req = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if req.get("op") == "interrupt":
                    pool.interrupt()
                    continue
                requests.put(req)
        finally:
            requests.put({"op": "shutdown"})

    threading.Thread(target=reader, name="spawn-pool-reader", daemon=True).start()

    # Every interrupt, from SPAWN's signal or from the socket, goes through
    # one handler that knows whether a cell is running.
    signal.signal(signal.SIGINT, pool.on_sigint)

    if hasattr(signal, "SIGBREAK"):
        # Windows: a CTRL_BREAK (from a terminal, say) behaves like SIGINT.
        signal.signal(signal.SIGBREAK, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))

    link.send({"event": "ready", "python": sys.version.split()[0], "pid": os.getpid()})

    while True:
        try:
            req = requests.get()
        except KeyboardInterrupt:
            continue  # an interrupt while idle is nothing
        op = req.get("op")
        rid = req.get("id")
        try:
            if op == "exec":
                pool.exec(req)
            elif op == "inspect":
                link.send({"id": rid, "event": "result", "data": pool.inspect(req.get("expression", ""))})
            elif op == "variables":
                link.send({"id": rid, "event": "result", "data": pool.variables()})
            elif op == "table_rows":
                page = pool.displays.table_rows(
                    str(req.get("ref", "")),
                    int(req.get("rowStart", 0)),
                    int(req.get("count", 100)),
                    req.get("sortBy"),
                    bool(req.get("descending", False)),
                )
                link.send({"id": rid, "event": "result", "data": page})
            elif op == "view_as":
                link.send({"id": rid, "event": "result", "data": pool.displays.view_as(str(req.get("ref", "")), str(req.get("view", "")))})
            elif op == "matrix_cells":
                cells = pool.displays.matrix_cells(req.get("ref", ""), int(req.get("row", 0)), int(req.get("col", 0)))
                link.send({"id": rid, "event": "result", "data": cells})
            elif op == "dataset_health":
                link.send({"id": rid, "event": "result", "data": pool.dataset_health(str(req.get("name", "")), req.get("target"))})
            elif op == "clear_variables":
                link.send({"id": rid, "event": "result", "data": pool.clear_variables()})
            elif op == "state":
                link.send({"id": rid, "event": "result", "data": pool.state()})
            elif op == "configure":
                pool.displays.plot_theme = req.get("plot")
                pool.displays.configure_matplotlib()
                link.send({"id": rid, "event": "result", "data": True})
            elif op == "shutdown":
                break
            else:
                link.send({"id": rid, "event": "result", "data": None})
        except KeyboardInterrupt:
            pool.interruptible = False
            if op == "exec":
                # Should not happen any more; if it does, finish the exec
                # properly so the console does not stay busy.
                pool.current_id = None
                link.send({"id": rid, "event": "done", "ok": False, "durationMs": 0})
            elif rid is not None:
                link.send({"id": rid, "event": "result", "data": None})
        except Exception as err:  # never let a protocol bug take the pool down
            link.send({"id": rid, "event": "result", "data": None, "error": f"{type(err).__name__}: {err}"})


if __name__ == "__main__":
    main()
