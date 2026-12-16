"""Exercise pool.py end to end without SPAWN: a tiny host on a local socket.

    python pool_test.py /path/to/python

Starts pool.py under the given interpreter, sends a few requests, and
prints a compact summary of what came back. Exit code is non-zero if any
expectation fails. Needs numpy, pandas and matplotlib in that interpreter
for the rich checks; they are skipped otherwise.
"""

from __future__ import annotations

import base64
import json
import os
import secrets
import socket
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
POOL = os.path.join(HERE, "pool.py")


def main(python: str) -> int:
    server = socket.socket()
    server.bind(("127.0.0.1", 0))
    server.listen(1)
    port = server.getsockname()[1]
    token = secrets.token_hex(16)
    env = dict(os.environ, SPAWN_POOL_PORT=str(port), SPAWN_POOL_TOKEN=token, MPLBACKEND="Agg", PYTHONUNBUFFERED="1")
    child = subprocess.Popen([python, "-u", POOL], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    conn, _ = server.accept()
    reader = conn.makefile("r", encoding="utf-8")
    assert reader.readline().strip() == token, "token mismatch"
    ready = json.loads(reader.readline())
    print("ready:", ready)

    failures = 0
    rid = 0

    def request(op: str, **fields) -> list[dict]:
        nonlocal rid
        rid += 1
        conn.sendall((json.dumps({"id": rid, "op": op, **fields}) + "\n").encode())
        events = []
        while True:
            msg = json.loads(reader.readline())
            events.append(msg)
            if msg.get("event") in ("done", "result"):
                return events

    def expect(cond: bool, label: str) -> None:
        nonlocal failures
        print(("ok  " if cond else "FAIL"), label)
        if not cond:
            failures += 1

    ev = request("exec", code="x = 1 + 1\nx", file="t.py", startLine=1, scope="cell")
    expect(ev[0]["event"] == "display" and ev[0]["payload"] == {"kind": "text", "text": "2"}, "bare expression echoes")
    expect(ev[-1]["ok"] is True, "exec ok")

    ev = request("exec", code='"""a docstring"""\nz = 3', file="t.py", startLine=1, scope="cell")
    expect(len(ev) == 1, "a bare string constant is a docstring, not output")
    ev = request("exec", code='"""only a docstring"""', file="t.py", startLine=1, scope="cell")
    expect(len(ev) == 1, "a lone docstring cell prints nothing")

    ev = request("exec", code="print('hello from pool')", file="t.py", startLine=1, scope="cell")
    expect(ev[-1]["ok"] is True and len(ev) == 1, "print goes to stdout, not the socket")

    ev = request("exec", code="y = x + 40\n", file="t.py", startLine=5, scope="cell")
    ev = request("variables")
    names = {v["name"]: v for v in ev[-1]["data"]}
    expect(names.get("y", {}).get("summary") == "42", "state persists between execs")
    expect(names.get("y", {}).get("device") is None, "variables carry a device field (None without torch)")

    # The device field without real torch: a stand-in module with the same
    # surface (Tensor.device.type, nn.Module.parameters) exercises the path.
    fake_torch = (
        "import sys, types\n"
        "torch = types.ModuleType('torch')\n"
        "class _Dev:\n"
        "    def __init__(self, t): self.type = t\n"
        "class Tensor:\n"
        "    def __init__(self, dev='cpu'): self.device = _Dev(dev)\n"
        "    def numel(self): return 3\n"
        "    def element_size(self): return 4\n"
        "torch.Tensor = Tensor\n"
        "torch.nn = types.ModuleType('torch.nn')\n"
        "class Module:\n"
        "    def parameters(self): return iter([Tensor('mps'), Tensor('mps')])\n"
        "torch.nn.Module = Module\n"
        "sys.modules['torch'] = torch\n"
        "class Net(Module): pass\n"
        "class Empty(Module):\n"
        "    def parameters(self): return iter([])\n"
        "t = Tensor('cpu'); model = Net(); empty = Empty()\n"
        "class Plain: pass\n"
        "plain = Plain()\n"
    )
    request("exec", code=fake_torch, file="t.py", startLine=1, scope="cell")
    names = {v["name"]: v for v in request("variables")[-1]["data"]}
    expect(names["t"]["device"] == "cpu" and names["t"]["summary"] == "Tensor", "a tensor reports its device; an anonymous repr becomes the class name")
    expect(names["model"]["device"] == "mps" and names["model"]["summary"] == "Net · 6 params" and names["model"]["size"] == 24, "a module reports its first parameter's device, parameter count and bytes")
    expect(names["empty"]["device"] is None and names["empty"]["summary"] == "Empty · 0 params", "a module without parameters has no device")
    expect(names["plain"]["device"] is None and names["plain"]["summary"] == "Plain", "plain objects have no device")
    request("exec", code="del sys.modules['torch'], torch, t, model, empty, plain, Net, Empty, Module, Tensor", file="t.py", startLine=1, scope="cell")

    import tempfile
    work = tempfile.mkdtemp(prefix="spawn-cwd-")
    sub = os.path.join(work, "puzzles")
    os.makedirs(sub)
    with open(os.path.join(sub, "helper.py"), "w") as fh:
        fh.write("VALUE = 'beside the file'\n")
    with open(os.path.join(sub, "data.txt"), "w") as fh:
        fh.write("found\n")
    script = os.path.join(sub, "tester.py")
    ev = request("exec", code="import os, sys\nos.getcwd()", file=script, startLine=1, scope="cell", cwd=sub)
    expect(ev[0]["payload"]["text"] == repr(os.path.realpath(sub)) or ev[0]["payload"]["text"] == repr(sub), "exec chdirs to the requested working directory")
    ev = request("exec", code="sys.path[0]", file=script, startLine=1, scope="cell", cwd=sub)
    expect(ev[0]["payload"]["text"] == repr(sub), "the file's folder is first on sys.path")
    ev = request("exec", code="import helper\nopen('data.txt').read().strip() + ' / ' + helper.VALUE", file=script, startLine=1, scope="cell", cwd=sub)
    expect(ev[0]["payload"]["text"] == repr("found / beside the file"), "relative paths and sibling imports resolve like `python tester.py`")
    ev2 = request("exec", code="sys.path.count(sys.path[0])", file=script, startLine=1, scope="cell", cwd=sub)
    expect(ev2[0]["payload"]["text"] == "1", "the sys.path entry is replaced, not accumulated")
    ev = request("exec", code="os.getcwd()", file=os.path.join(work, "top.py"), startLine=1, scope="cell", cwd=work)
    expect(ev[0]["payload"]["text"] in (repr(work), repr(os.path.realpath(work))), "a later exec can move the working directory again")

    ev = request("exec", code="\n\n1/0", file="t.py", startLine=10, scope="cell")
    err = ev[0]["payload"]
    expect(err["kind"] == "error" and err["type"] == "ZeroDivisionError", "errors become payloads")
    expect('line 12' in err["traceback"], "traceback lines are offset by startLine")
    expect("pool.py" not in err["traceback"], "pool internals stay out of tracebacks")

    ev = request("exec", code="x = 1\ny = 2\nz = (3,\n", file="t.py", startLine=40, scope="cell")
    err = ev[0]["payload"]
    expect(err["kind"] == "error" and err["type"] == "SyntaxError", "a syntax error in a cell becomes a payload")
    expect("line 42" in err["traceback"], "a syntax error reports the line in the file, not in the cell")
    expect("ast.py" not in err["traceback"], "Python's own parser stays out of a syntax error's traceback")
    ev = request("exec", code="import definitely_not_a_module", file="t.py", startLine=1, scope="cell")
    expect("spawn_import" not in ev[0]["payload"]["traceback"], "the import hook frame is hidden too")

    ev = request("inspect", expression="x")
    expect(ev[-1]["data"] == {"kind": "text", "text": "2"}, "inspect a name")
    ev = request("inspect", expression="x + 1")
    expect(ev[-1]["data"] is None, "inspect refuses expressions")

    # Tables from plain Python need no packages: paging, row labels, sorting
    # across every row, and what a page request says when the table is gone.
    def show(code: str) -> dict:
        return request("exec", code=code, file="t.py", startLine=1, scope="cell")[0]["payload"]

    def rows_of(ref: str, start: int, count: int = 200, **more) -> dict:
        return request("table_rows", ref=ref, rowStart=start, count=count, **more)[-1]["data"]

    tab = show("recs = [{'n': (i * 7) % 500, 'tie': i % 2, 'name': None if i % 50 == 0 else f'r{i}'} for i in range(500)]\nrecs")
    expect(tab["kind"] == "table" and tab["shape"] == [500, 3] and len(tab["rows"]) == 200 and tab["notes"] == [], "500 records → first page of a table")
    page = rows_of(tab["ref"], 400, 100)
    expect(page["status"] == "ok" and page["index"] == list(range(400, 500)) and page["rows"][50][0] == (450 * 7) % 500 and page["total"] == 500, "a later page of records carries its row numbers")
    page = rows_of(tab["ref"], 0, 3, sortBy=0, descending=True)
    expect(page["sorted"] is True and [r[0] for r in page["rows"]] == [499, 498, 497] and page["index"] == [357, 214, 71], "records sort across every row and keep their row numbers")
    page = rows_of(tab["ref"], 0, 500, sortBy=1, descending=True)
    expect(page["index"][:3] == [1, 3, 5] and page["index"][250:253] == [0, 2, 4], "the sort is stable: ties stay in their original order, descending too")
    for desc in (False, True):
        page = rows_of(tab["ref"], 480, 20, sortBy=2, descending=desc)
        expect(page["sorted"] and [r[2] for r in page["rows"]][-10:] == [None] * 10 and page["rows"][9][2] is not None, f"empty cells sort last (descending={desc})")
    page = rows_of("tdeadbeef-1", 0)
    expect(page["status"] == "restarted" and page["rows"] == [] and "earlier run" in page["message"], "a ref from another console is refused, not answered with another table")
    first_ref = tab["ref"]
    for i in range(21):
        show(f"[{{'k': {i}}}]")
    page = rows_of(first_ref, 200)
    expect(page["status"] == "evicted" and page["rows"] == [] and "Run the cell again" in page["message"], "a table pushed out by 20 newer ones says so")
    tab = show("[{'text': 'x' * 5000, 'short': 'ok'}]")
    expect(len(tab["rows"][0][0]) == 301 and tab["rows"][0][1] == "ok" and any("cut short" in n for n in tab["notes"]), "a very long text cell is cut, with a note")
    wide = show("[{f'c{j}': j for j in range(450)}]")
    expect(wide["shape"] == [1, 450] and len(wide["columns"]) == 200 and len(wide["rows"][0]) == 200, "a very wide table sends its first 200 columns")
    expect(wide["columns"][49]["stats"] is not None and wide["columns"][50]["stats"] is None and wide["columns"][50]["nulls"] is None, "statistics stop after 50 columns")
    expect(any("first 200 of 450 columns" in n for n in wide["notes"]) and any("first 50 columns" in n for n in wide["notes"]), "both limits are said in the table's notes")

    # A stand-in with polars' surface (no index, slice().rows(), schema) and
    # its module name: the polars path and the weak reference, without polars.
    fake_polars = (
        "import gc, weakref\n"
        "class _Dtype:\n"
        "    def is_numeric(self): return True\n"
        "    def __str__(self): return 'Int64'\n"
        "class _Col:\n"
        "    def __init__(self, v): self.v = v\n"
        "    def min(self): return min(self.v)\n"
        "    def max(self): return max(self.v)\n"
        "    def mean(self): return sum(self.v) / len(self.v)\n"
        "    def std(self): return 0.0\n"
        "    def null_count(self): return 0\n"
        "class Frame:\n"
        "    __module__ = 'polars.dataframe.frame'\n"
        "    def __init__(self, data): self.data = data; self.columns = list(data); self.schema = {k: _Dtype() for k in data}\n"
        "    height = property(lambda self: len(next(iter(self.data.values()))))\n"
        "    width = property(lambda self: len(self.data))\n"
        "    def __getitem__(self, name): return _Col(self.data[name])\n"
        "    def head(self, n): return Frame({k: v[:n] for k, v in self.data.items()})\n"
        "    def slice(self, start, count): return Frame({k: v[start:start + count] for k, v in self.data.items()})\n"
        "    def rows(self): return list(zip(*self.data.values()))\n"
        "pl_df = Frame({'a': list(range(300)), 'b': [i * 2 for i in range(300)]})\n"
        "pl_alive = weakref.ref(pl_df)\n"
        "pl_df"
    )
    tab = show(fake_polars)
    expect(tab["kind"] == "table" and tab["source"] == "polars" and tab["shape"] == [300, 2] and tab["index"][:2] == [0, 1] and tab["columns"][0]["stats"]["max"] == 299, "a polars-shaped frame is a table")
    page = rows_of(tab["ref"], 200)
    expect(page["status"] == "ok" and page["index"] == list(range(200, 300)) and page["rows"][0] == [200, 400], "polars pages number their rows from where they start")
    page = rows_of(tab["ref"], 0, sortBy=0)
    expect(page["sorted"] is False and page["rows"] == [] and "polars" in (page["message"] or ""), "sorting every row of a polars table is declined, with the reason")
    expect(show("pl_df")["ref"] == tab["ref"], "showing the same object again reuses its entry")
    request("exec", code="del pl_df\n0", file="t.py", startLine=1, scope="cell")
    request("exec", code="0", file="t.py", startLine=1, scope="cell")
    expect(show("gc.collect(); pl_alive() is None")["text"] == "True", "a displayed frame is freed by del: the console holds no strong reference")
    page = rows_of(tab["ref"], 200)
    expect(page["status"] == "gone" and page["rows"] == [] and page["message"] == "This table is no longer in memory; run the cell again.", "paging a freed table says it is no longer in memory")

    try:
        import numpy  # noqa: F401  (only to decide whether to run the rich checks here)

        rich = True
    except ImportError:
        rich = False
    probe = subprocess.run([python, "-c", "import numpy, pandas, matplotlib"], capture_output=True)
    rich = probe.returncode == 0
    if rich:
        ev = request("exec", code="import numpy as np\na = np.arange(24.).reshape(2,3,4)\na", file="t.py", startLine=1, scope="cell")
        arr = ev[0]["payload"]
        expect(arr["kind"] == "array" and arr["shape"] == [2, 3, 4] and arr["previewAxes"] == [0, 1], "numpy array payload")
        expect(arr["stats"]["max"] == 23.0, "array stats")

        ev = request("exec", code="import pandas as pd\ndf = pd.DataFrame({'a':[1,2,None],'b':['x','y','z']})\ndf", file="t.py", startLine=1, scope="cell")
        tab = ev[0]["payload"]
        expect(tab["kind"] == "table" and tab["shape"] == [3, 2] and tab["columns"][0]["nulls"] == 1, "DataFrame payload")
        ref = tab["ref"]
        ev = request("table_rows", ref=ref, rowStart=1, count=5)
        expect(len(ev[-1]["data"]["rows"]) == 2 and ev[-1]["data"]["index"] == [1, 2], "table paging")

        request("exec", code="scalar = np.float64(2.5)\nsmall = np.zeros((400, 5), dtype='float32')", file="t.py", startLine=1, scope="cell")
        names = {v["name"]: v for v in request("variables")[-1]["data"]}
        expect(names["small"]["shape"] == [400, 5] and names["small"]["dtype"] == "float32" and names["small"]["size"] == 8000, "array variables carry shape, dtype and bytes")
        expect(names["scalar"]["summary"] == "2.5 float64" and names["scalar"]["shape"] == [], "a 0-d value shows its number")
        expect(names["df"]["shape"] == [3, 2] and isinstance(names["df"]["size"], int) and names["df"]["size"] > 0, "a DataFrame carries its shape and memory use")
        expect(names["df"]["summary"] == "DataFrame 3×2", "DataFrame summary")

        code = (
            "import matplotlib.pyplot as plt\n"
            "plt.figure(); plt.plot([1,2,3]); plt.title('one'); plt.show()\n"
            "plt.figure(); plt.plot([3,2,1]); plt.show()\n"
        )
        ev = request("exec", code=code, file="t.py", startLine=1, scope="cell")
        figs = [e for e in ev if e.get("event") == "display" and e["payload"]["kind"] == "figure"]
        expect(len(figs) == 2, "both plt.show() figures captured")
        expect(figs[0]["payload"]["title"] == "one", "figure title")

        ev = request("exec", code="fig, ax = plt.subplots(); ax.plot([1]); fig", file="t.py", startLine=1, scope="cell")
        figs = [e for e in ev if e.get("event") == "display" and e["payload"]["kind"] == "figure"]
        expect(len(figs) == 1, "a bare figure renders once, not twice")
        code = (
            "y_true = np.array([0,0,1,1,2,2,2,1,0,2])\n"
            "y_pred = np.array([0,1,1,1,2,0,2,1,0,2])\n"
            "cm = np.array([[2,1,0],[0,3,0],[1,0,3]])\n"
            "cm"
        )
        ev = request("exec", code=code, file="t.py", startLine=1, scope="cell")
        mat = ev[0]["payload"]
        expect(mat["kind"] == "matrix" and mat["values"] == [[2, 1, 0], [0, 3, 0], [1, 0, 3]], "confusion matrix payload")
        expect(mat["rowTotals"] == [3, 3, 4] and mat["colTotals"] == [3, 4, 3], "matrix totals")
        expect(abs(mat["perClass"][1]["precision"] - 0.75) < 1e-9 and mat["perClass"][1]["recall"] == 1.0, "per-class precision/recall")
        expect(mat["samples"] is True, "y_true/y_pred found in the namespace")
        ev = request("matrix_cells", ref=mat["ref"], row=2, col=0)
        expect(ev[-1]["data"] == [5], "matrix_cells returns the sample indices for a cell")
        ev = request("matrix_cells", ref=mat["ref"], row=0, col=1)
        expect(ev[-1]["data"] == [1], "off-diagonal cell indices")

        ev = request("exec", code="ct = pd.crosstab(pd.Series(y_true, name='true'), pd.Series(y_pred, name='pred'))\nct", file="t.py", startLine=1, scope="cell")
        expect(ev[0]["payload"]["kind"] == "matrix" and ev[0]["payload"]["labels"] == ["0", "1", "2"], "a crosstab DataFrame is a labelled matrix")

        ev = request("exec", code="imgs = np.random.default_rng(0).normal(size=(8, 3, 16, 16)).astype('float32')\nimgs", file="t.py", startLine=1, scope="cell")
        im = im4 = ev[0]["payload"]
        expect(im["kind"] == "images" and im["count"] == 8 and len(im["thumbs"]) == 8 and im["layout"] == "NCHW", "NCHW float batch → image grid")
        expect(im["normalized"] is True and im["thumbSize"] == [16, 16], "floats outside 0..255 are normalised")
        expect(base64.b64decode(im["thumbs"][0])[:8] == b"\x89PNG\r\n\x1a\n", "thumbs are PNG")

        ev = request("exec", code="gray = (np.random.default_rng(1).random((5, 16, 16)) * 255).astype('uint8')\ngray", file="t.py", startLine=1, scope="cell")
        im = ev[0]["payload"]
        expect(im["kind"] == "images" and im["count"] == 5 and im["layout"] == "NHW" and im["normalized"] is False, "(N, H, W) uint8 → grayscale grid")

        ev = request("exec", code="np.zeros((32, 128))", file="t.py", startLine=1, scope="cell")
        expect(ev[0]["payload"]["kind"] == "array", "a plain 2D float array stays an array card")

        report = "{'cat': {'precision': 0.8, 'recall': 0.5, 'f1-score': 0.615, 'support': 10}, 'dog': {'precision': 0.6, 'recall': 0.9, 'f1-score': 0.72, 'support': 12}, 'accuracy': {'precision': 0.7, 'recall': 0.7, 'f1-score': 0.7, 'support': 22}}"
        ev = request("exec", code=f"rep = {report}\nrep", file="t.py", startLine=1, scope="cell")
        tab = ev[0]["payload"]
        expect(tab["kind"] == "table" and tab["source"] == "other" and tab["index"] == ["cat", "dog", "accuracy"], "classification report dict → table")
        expect([c["name"] for c in tab["columns"]] == ["precision", "recall", "f1-score", "support"], "report columns")
        ev = request("table_rows", ref=tab["ref"], rowStart=1, count=5)
        page = ev[-1]["data"]
        expect(len(page["rows"]) == 2 and page["rows"][0][0] == 0.6 and page["index"] == ["dog", "accuracy"], "dict table paging keeps the row labels")

        ev = request("exec", code="{'lr': 0.01, 'epochs': 10, 'name': 'run-a'}", file="t.py", startLine=1, scope="cell")
        expect(ev[0]["payload"]["kind"] == "table" and ev[0]["payload"]["columns"][0]["name"] == "key", "flat dict → key/value table")
        ev = request("exec", code="[{'a': 1, 'b': 2.5}, {'a': 2, 'b': None}]", file="t.py", startLine=1, scope="cell")
        expect(ev[0]["payload"]["kind"] == "table" and ev[0]["payload"]["columns"][1]["nulls"] == 1, "records → table with null counts")
        ev = request("exec", code="{'nested': {'deep': {'x': 1}}}", file="t.py", startLine=1, scope="cell")
        expect(ev[0]["payload"]["kind"] == "text", "a dict with non-scalar leaves stays text")

        code = (
            "rng = np.random.default_rng(0); n = 400\n"
            "sick = pd.DataFrame({'passenger_id': np.arange(1, n + 1),"
            " 'age': rng.integers(18, 90, n).astype(float),"
            " 'income': rng.integers(1000, 250000, n).astype(float),"
            " 'region': ['north'] * n,"
            " 'price': [f'{v:.1f}' for v in rng.random(n) * 100],"
            " 'survived': (rng.random(n) < 0.1).astype(int)})\n"
            "sick.loc[rng.choice(n, 12, replace=False), 'age'] = np.nan\n"
            "sick['paid_out'] = sick['survived'] * 100.0 + rng.random(n) * 0.01\n"
            "sick = pd.concat([sick, sick.iloc[:8]], ignore_index=True)\n"
            "clean = pd.DataFrame({'a': rng.normal(size=n), 'b': rng.normal(size=n) * 3, 'c': rng.integers(0, 3, n)})\n"
            "ids = pd.DataFrame({'user_id': np.arange(n), 'x': rng.normal(size=n), 'y': rng.normal(size=n)})\n"
            "mat = np.column_stack([rng.normal(size=n), rng.normal(size=n) * 5000]); mat[3, 0] = np.nan\n"
        )
        request("exec", code=code, file="t.py", startLine=1, scope="cell")
        ev = request("dataset_health", name="sick")
        health = ev[-1]["data"]
        found = {f["id"]: f for f in health["findings"]}
        expect(health["kind"] == "dataframe" and health["rows"] == 408 and health["cols"] == 7, "dataset_health describes the frame")
        expect(found.get("missing", {}).get("detail", "").startswith("age: 12 missing of 408 (3%)"), "missing values are counted per column")
        expect(found.get("imbalance", {}).get("column") == "survived" and "accuracy means the model may have learned nothing" in found["imbalance"]["detail"], "class imbalance on the named target")
        expect(found.get("leakage", {}).get("column") == "paid_out" and "answer in disguise" in found["leakage"]["detail"], "a column correlated with the target is flagged as leakage")
        expect("income ranges from" in found.get("scale", {}).get("detail", "") and "age ranges from" in found["scale"]["detail"], "features on very different scales name both extremes")
        expect(found.get("duplicates", {}).get("title") == "8 duplicate rows", "duplicate rows are counted")
        expect(found.get("constant", {}).get("column") == "region", "a constant column is named")
        expect(found.get("numeric_text", {}).get("column") == "price", "text that looks numeric is named")
        expect([c["name"] for c in health["columns"]][:2] == ["passenger_id", "age"] and health["columns"][1]["missing"] == 12, "column table carries missing counts")
        ev = request("dataset_health", name="clean")
        expect(ev[-1]["data"]["findings"] == [], "a clean frame has no findings")
        ev = request("dataset_health", name="ids")
        expect([f["id"] for f in ev[-1]["data"]["findings"]] == ["id_column"], "a unique-integer id column is the only finding")
        ev = request("dataset_health", name="mat")
        ids = [f["id"] for f in ev[-1]["data"]["findings"]]
        expect(ev[-1]["data"]["kind"] == "array" and ids == ["missing", "scale"], "a 2-D numpy array gets missing and scale checks")
        ev = request("dataset_health", name="x")
        expect(ev[-1]["data"] is None, "dataset_health ignores non-datasets")
        ev = request("dataset_health", name="no_such_name")
        expect(ev[-1]["data"] is None, "dataset_health ignores unknown names")

        # Hypotheses: the target is a guess that is named as one, and the
        # student's own choice replaces it.
        expect(health["target"] == {"name": "survived", "how": "name", "why": "its name is a usual one for the column a model predicts"}, "the report says which column it took as the target, and why")
        expect(found["imbalance"]["title"] == "Possible class imbalance in survived" and found["imbalance"]["detail"].startswith("The column survived looks like the target (its name is a usual one for the column a model predicts). If that is right, "), "imbalance on a guessed target reads as a hypothesis")
        expect(found["leakage"]["title"] == "paid_out may leak the target" and found["leakage"]["detail"].startswith("The column survived looks like the target (") and "choose the target on this card" in found["leakage"]["detail"], "leakage on a guessed target reads as a hypothesis and says how to correct it")
        chosen = request("dataset_health", name="sick", target="survived")[-1]["data"]
        by_id = {f["id"]: f for f in chosen["findings"]}
        expect(chosen["target"]["how"] == "chosen" and by_id["imbalance"]["title"] == "Class imbalance in survived" and by_id["imbalance"]["detail"].startswith("With survived as the target (your choice), "), "a chosen target is stated as the student's choice")
        other = request("dataset_health", name="sick", target="age")[-1]["data"]
        expect(other["target"]["name"] == "age" and not any(f["id"] in ("imbalance",) for f in other["findings"]) and not any(f["column"] == "paid_out" and f["id"] == "leakage" for f in other["findings"]), "choosing another target reruns the checks against it")
        none = request("dataset_health", name="sick", target=False)[-1]["data"]
        expect(none["target"]["how"] == "off" and not any(f["id"] in ("imbalance", "leakage") for f in none["findings"]), "with no target, nothing is inferred from one")
        absent = request("dataset_health", name="sick", target="nope")[-1]["data"]
        expect(absent["target"] == {"name": "nope", "how": "missing", "why": "there is no column called nope among those checked"}, "a chosen target that is not there is reported, not replaced by a guess")
        last = request("exec", code="guess = pd.DataFrame({'f': rng.normal(size=n), 'g': rng.normal(size=n), 'kind3': (rng.random(n) < 0.95).astype(int)})", file="t.py", startLine=1, scope="cell")
        guess = request("dataset_health", name="guess")[-1]["data"]
        expect(guess["target"]["how"] == "last" and guess["target"]["why"] == "it is the last column and has only 2 distinct values" and "If that is right" in guess["findings"][0]["detail"], "a target guessed from position says so")
        # Cleaning that keeps the shape: a second request reads the values as they are now.
        request("exec", code="before = sick.shape\nsick['age'] = sick['age'].fillna(sick['age'].median())\nassert sick.shape == before", file="t.py", startLine=1, scope="cell")
        again = request("dataset_health", name="sick")[-1]["data"]
        expect(not any(f["id"] == "missing" for f in again["findings"]) and again["columns"][1]["missing"] == 0, "checking again after filling missing values (same shape) gives a new report")

        # Row identity: every page carries the frame's own index labels.
        code = (
            "order = np.random.default_rng(7).permutation(500)\n"
            "row_ids = [f'id-{i:04d}' for i in order]\n"
            "vals = np.arange(500.0); vals[450] = 9999.0\n"
            "shuffled = pd.DataFrame({'v': vals, 'half': np.arange(500) // 250}, index=row_ids)\n"
            "shuffled"
        )
        tab = show(code)
        ids = json.loads(show("import json\njson.dumps(row_ids)")["text"][1:-1])
        loaded = list(tab["index"])
        for start in (200, 400):
            page = rows_of(tab["ref"], start)
            loaded += page["index"]
            expect(page["status"] == "ok" and page["rowStart"] == start and page["total"] == 500, f"page at {start} answers")
        expect(loaded == ids and loaded[450] != 450, "500 shuffled string IDs: every page carries the real index labels")
        page = rows_of(tab["ref"], 400, 100)
        expect(page["rows"][50][0] == 9999.0 and page["index"][50] == ids[450], "the maximum on row 450 keeps its own ID after paging")
        page = rows_of(tab["ref"], 0, 5, sortBy=0, descending=True)
        expect(page["sorted"] is True and page["rows"][0][0] == 9999.0 and page["index"][0] == ids[450] and page["index"][1] == ids[499], "sorting covers all 500 rows: the maximum comes first, under its own ID")
        page = rows_of(tab["ref"], 248, 4, sortBy=1, descending=True)
        expect(page["index"] == [ids[498], ids[499], ids[0], ids[1]], "a later page of a sort continues the same stable order")
        tab = show("num = pd.DataFrame({'v': np.arange(1000)})\nkept = num[num.v % 3 == 0]\nkept")
        page = rows_of(tab["ref"], 200, 3)
        expect(tab["index"][:3] == [0, 3, 6] and page["index"] == [600, 603, 606], "a filtered frame keeps its non-contiguous index on later pages")
        tab = show("num")
        page = rows_of(tab["ref"], 200, 3)
        expect(page["index"] == [200, 201, 202] and page["rows"] == [[200], [201], [202]], "a default RangeIndex pages as 200, 201, 202")
        tab = show("holes = pd.DataFrame({'x': [3.0, None, 1.0, None, 2.0], 'mixed': [1, 'a', 2.5, None, 'b']})\nholes")
        up, down = rows_of(tab["ref"], 0, sortBy=0), rows_of(tab["ref"], 0, sortBy=0, descending=True)
        expect([r[0] for r in up["rows"]] == [1.0, 2.0, 3.0, None, None] and [r[0] for r in down["rows"]] == [3.0, 2.0, 1.0, None, None] and down["index"] == [0, 4, 2, 1, 3], "missing values sort last in both directions")
        page = rows_of(tab["ref"], 0, sortBy=1)
        expect(page["sorted"] is False and page["rows"] == [] and page["status"] == "ok" and "cannot be put in one order" in page["message"], "a column that cannot be ordered declines the sort and says why")
        tab = show("shuffled['v']")
        page = rows_of(tab["ref"], 450, 1)
        expect(tab["shape"] == [500, 1] and page["index"] == [ids[450]] and page["rows"] == [[9999.0]], "a Series pages with its index too")
        tab = request("inspect", expression="shuffled.half")[-1]["data"]
        expect(rows_of(tab["ref"], 499, 1)["index"] == [ids[499]], "a column looked at by name can still be paged")

        # Memory: a displayed DataFrame is only weakly held.
        request("exec", code="heavy = pd.DataFrame({'a': np.zeros(1000)})\nheavy_alive = weakref.ref(heavy)", file="t.py", startLine=1, scope="cell")
        tab = show("heavy")
        expect(show("heavy")["ref"] == tab["ref"], "showing the same DataFrame twice keeps one entry")
        request("exec", code="del heavy\n0", file="t.py", startLine=1, scope="cell")
        expect(show("gc.collect(); heavy_alive() is None")["text"] == "True", "del frees a displayed DataFrame")
        page = rows_of(tab["ref"], 200)
        expect(page["status"] == "gone" and page["rows"] == [] and "no longer in memory" in page["message"], "its later pages say the table is no longer in memory")
        tab = show("pd.DataFrame(np.zeros((5, 3000)))")
        expect(tab["shape"] == [5, 3000] and len(tab["columns"]) == 200 and len(tab["rows"][0]) == 200 and sum(1 for c in tab["columns"] if c["stats"]) == 50, "a 3000-column frame: 200 columns sent, 50 summarised")
        expect(any("first 200 of 3,000 columns" in n for n in tab["notes"]) and len(rows_of(tab["ref"], 0)["rows"][0]) == 200, "and its notes and later pages agree")
        tab = show("pd.DataFrame({'t': ['y' * 50000, 'short']}, index=['k' * 1000, 'b'])")
        expect(len(tab["rows"][0][0]) == 301 and len(tab["index"][0]) == 301 and tab["rows"][1][0] == "short" and any("cut short" in n for n in tab["notes"]), "long text cells and labels are cut, with a note")
        expect(any("cut short" in n for n in rows_of(tab["ref"], 0)["notes"]), "a later page with cut text carries the note too")

        # Guesses from shape: the plain view unless something supports another.
        arr = show("adjacency = np.array([[0, 1, 1, 0], [1, 0, 0, 1], [1, 0, 0, 1], [0, 1, 1, 0]])\nadjacency")
        expect(arr["kind"] == "array" and arr["asMatrix"]["kind"] == "matrix" and arr["asMatrix"]["samples"] is False and "because" not in arr["asMatrix"], "a square array of whole numbers stays an array; the confusion matrix is only on offer")
        arr = show("src = np.array([0, 0, 1, 2]); dst = np.array([1, 2, 3, 3])\nnp.array([[0, 1, 1, 0], [0, 0, 0, 1], [0, 0, 0, 1], [0, 0, 0, 0]])")
        expect(arr["kind"] == "array" and arr["asMatrix"]["samples"] is True, "matching counts from lists not named like labels (edge ends) are not taken as evidence")
        expect("y_true and y_pred in your variables give exactly these counts" in mat["because"] and mat["neutral"]["kind"] == "array" and mat["neutral"]["shape"] == [3, 3], "an automatic confusion matrix says what it rests on and carries the plain array")
        ct = show("ct")
        expect("y_true and y_pred" in ct["because"] and ct["neutral"]["kind"] == "table" and ct["neutral"]["index"] == [0, 1, 2], "a crosstab of known label lists says so and carries the plain table")
        ct = show("pd.crosstab(pd.Series(list('aabbc'), name='true'), pd.Series(list('abbbc'), name='pred'))")
        expect(ct["kind"] == "matrix" and "pd.crosstab" in ct["because"] and "rows (true) and columns (pred)" in ct["because"] and ct["samples"] is False, "a named crosstab says why it is read as a confusion matrix")
        tab = show("pd.DataFrame(adjacency, index=list('abcd'), columns=list('abcd'))")
        expect(tab["kind"] == "table" and tab["asMatrix"]["labels"] == ["a", "b", "c", "d"], "a square labelled DataFrame without names stays a table; the matrix is on offer")
        expect("usual layout of a batch of images (N, C, H, W)" in im4["because"] and im4["neutral"]["kind"] == "array", "a 4-D image batch says why and carries the plain array")
        expect("uint8" in im["because"], "uint8 pixels are the evidence for a 3-D image stack")
        arr = show("volume = np.random.default_rng(2).normal(size=(3, 10, 12))\nvolume")
        expect(arr["kind"] == "array" and arr["shape"] == [3, 10, 12] and isinstance(arr.get("imagesRef"), str), "a 3-D float array is an array; images are only on offer")
        view = request("view_as", ref=arr["imagesRef"], view="images")[-1]["data"]
        expect(view["status"] == "ok" and view["payload"]["kind"] == "images" and view["payload"]["layout"] == "CHW" and view["payload"]["count"] == 1, "asking for images draws them")
        request("exec", code="del volume\n0", file="t.py", startLine=1, scope="cell")
        request("exec", code="gc.collect()\n0", file="t.py", startLine=1, scope="cell")
        view = request("view_as", ref=arr["imagesRef"], view="images")[-1]["data"]
        expect(view["status"] == "gone" and "no longer in memory" in view["message"], "asking after the array was deleted says it is gone")
    else:
        print("skip rich checks (numpy/pandas/matplotlib missing)")

    # interrupt: start a long exec, send SIGINT, expect a KeyboardInterrupt payload
    rid += 1
    conn.sendall((json.dumps({"id": rid, "op": "exec", "code": "import time\nwhile True: time.sleep(0.05)", "file": "t.py", "startLine": 1, "scope": "cell"}) + "\n").encode())
    time.sleep(0.4)
    conn.sendall((json.dumps({"op": "interrupt"}) + "\n").encode())
    msgs = []
    while True:
        msg = json.loads(reader.readline())
        msgs.append(msg)
        if msg.get("event") == "done":
            break
    expect(any(m.get("payload", {}).get("type") == "KeyboardInterrupt" for m in msgs), "interrupt stops a running exec")
    ev = request("exec", code="'alive'", file="t.py", startLine=1, scope="cell")
    if "payload" not in ev[0]:
        print("unexpected events after interrupt:", ev)
    expect(ev[0].get("payload", {}).get("text") == "'alive'", "pool survives the interrupt")

    # The interrupt op alone (all SPAWN can send on Windows) must also wake a
    # blocking sleep there; on Unix SPAWN adds a real SIGINT, tested below.
    if os.name == "nt":
        rid += 1
        conn.sendall((json.dumps({"id": rid, "op": "exec", "code": "import time\ntime.sleep(30)", "file": "t.py", "startLine": 1, "scope": "cell"}) + "\n").encode())
        time.sleep(0.3)
        started = time.monotonic()
        conn.sendall((json.dumps({"op": "interrupt"}) + "\n").encode())
        msgs = []
        while True:
            msg = json.loads(reader.readline())
            msgs.append(msg)
            if msg.get("event") == "done":
                break
        expect(time.monotonic() - started < 5, "the interrupt op wakes a blocking sleep on Windows")
        expect(any(m.get("payload", {}).get("type") == "KeyboardInterrupt" for m in msgs), "and reports KeyboardInterrupt")

    if os.name != "nt":
        rid += 1
        conn.sendall((json.dumps({"id": rid, "op": "exec", "code": "import time\ntime.sleep(30)", "file": "t.py", "startLine": 1, "scope": "cell"}) + "\n").encode())
        time.sleep(0.3)
        child.send_signal(2)
        msgs = []
        while True:
            msg = json.loads(reader.readline())
            msgs.append(msg)
            if msg.get("event") == "done":
                break
        expect(any(m.get("payload", {}).get("type") == "KeyboardInterrupt" for m in msgs), "SIGINT interrupts a blocking sleep")

    if os.name != "nt":
        # What SPAWN really does on Unix: the interrupt op AND a SIGINT, for
        # one press. Every exec must still end with `done`, and the console
        # must survive any number of presses, running or idle.
        ended = 0
        for _ in range(25):
            rid += 1
            conn.sendall((json.dumps({"id": rid, "op": "exec", "code": "while True: pass", "file": "t.py", "startLine": 1, "scope": "cell"}) + "\n").encode())
            time.sleep(0.05)
            conn.sendall((json.dumps({"op": "interrupt"}) + "\n").encode())
            child.send_signal(2)
            while True:
                msg = json.loads(reader.readline())
                if msg.get("id") == rid and msg.get("event") == "done":
                    ended += 1
                    break
                if msg.get("id") == rid and msg.get("event") == "result":
                    break
        expect(ended == 25, f"a double interrupt always ends the exec with done ({ended}/25)")
        for _ in range(50):
            conn.sendall((json.dumps({"op": "interrupt"}) + "\n").encode())
            child.send_signal(2)
        time.sleep(0.2)
        ev = request("exec", code="'still alive'", file="t.py", startLine=1, scope="cell")
        expect(ev[0].get("payload", {}).get("text") == "'still alive'", "interrupts while idle leave the console alone")
        names = {v["name"] for v in request("variables")[-1]["data"]}
        expect("y" in names, "variables survive the interrupts")

    # The state op: when the console started and how many execs have finished.
    before_state = request("state")[-1]["data"]
    expect(
        isinstance(before_state.get("started"), float)
        and before_state["started"] <= time.time()
        and time.time() - before_state["started"] < 600
        and before_state["python"] == ready["python"]
        and os.path.isabs(before_state["executable"])
        and os.path.isdir(before_state["cwd"]),
        "state reports the start time, the Python and the working directory",
    )
    request("exec", code="counted = 1", file="t.py", startLine=1, scope="cell")
    request("exec", code="1/0", file="t.py", startLine=1, scope="cell")
    after_state = request("state")[-1]["data"]
    expect(after_state["execCount"] == before_state["execCount"] + 2, "state counts every finished exec, failed ones too")
    expect(after_state["started"] == before_state["started"], "the start time does not move")

    # clear_variables: the student's names go, Python and its modules stay.
    setup = (
        "import json as js, random\n"
        "random.seed(7)\n"
        "expected_next = random.Random(7).random()\n"
        "keep_me = [1, 2, 3]\n"
        "_private = 5\n"
        "def helper(): return 1\n"
        "class Thing: pass\n"
        "import builtins\n"
        "builtins._spawn_test_expected = expected_next\n"
        "rows = [{'a': i} for i in range(300)]\n"
        "rows"
    )
    shown = request("exec", code=setup, file="t.py", startLine=1, scope="cell")[0]["payload"]
    expect(shown.get("kind") == "table" and rows_of(shown["ref"], 200, 100)["status"] == "ok", "a table shown before the clear pages normally")
    names = {v["name"] for v in request("variables")[-1]["data"]}
    expect({"keep_me", "rows"} <= names, "the variables exist before the clear")
    cleared = request("clear_variables")[-1]["data"]
    expect(isinstance(cleared, dict) and cleared.get("cleared", 0) >= 7, "clear_variables answers with how many names it removed")
    expect(request("variables")[-1]["data"] == [], "no variables are left after the clear")
    ev = request("exec", code="sorted(n for n in dir() if not n.startswith('__'))", file="t.py", startLine=1, scope="cell")
    expect(ev[0]["payload"]["text"] == "[]", "functions, classes, module names and _private are gone too")
    ev = request("exec", code="(__name__, __file__)", file="t.py", startLine=1, scope="cell")
    expect(ev[0]["payload"]["text"] == repr(("__main__", "t.py")), "names that start with two underscores stay")
    ev = request("exec", code="keep_me", file="t.py", startLine=1, scope="cell")
    expect(ev[-1]["ok"] is False and ev[0]["payload"]["type"] == "NameError", "a cleared name is a NameError, as in a fresh Python")
    ev = request("exec", code="import sys, random, builtins\n('json' in sys.modules, random.random() == builtins._spawn_test_expected)", file="t.py", startLine=1, scope="cell")
    expect(ev[0]["payload"]["text"] == "(True, True)", "imported libraries stay loaded and keep their settings (the random seed was not reset)")
    page = rows_of(shown["ref"], 200, 100)
    expect(page["status"] == "gone" and page["rows"] == [] and "cleared" in page["message"], "a table from before the clear says its variable was cleared")
    ev = request("exec", code="x = 1 + 1\ny = x + 40\n_ = None\nprint('still printing')", file="t.py", startLine=1, scope="cell")
    expect(ev[-1]["ok"] is True, "the console runs code normally after a clear")
    tab = show("[{'k': 1}, {'k': 2}]")
    expect(tab["kind"] == "table" and rows_of(tab["ref"], 0, 2)["status"] == "ok", "tables shown after a clear page normally")
    expect(request("state")[-1]["data"]["started"] == before_state["started"], "a clear is not a restart: the start time is unchanged")

    rid += 1
    conn.sendall((json.dumps({"id": rid, "op": "shutdown"}) + "\n").encode())
    child.wait(timeout=5)
    out, err = child.communicate()
    expect("hello from pool" in out, "stdout reached the pipe")
    print("stderr tail:", err[-300:].strip() or "(empty)")
    print("failures:", failures)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else sys.executable))
