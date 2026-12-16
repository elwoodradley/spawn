# SPAWN Phase 2 proposal

**Status: proposal for the owner to review.** Sections 2 and 3 have since
been built on branch `phase-2`; each starts with a status note that says what
was built, what was not and what differed. Nothing else in this document is
built. [PHASE2_CHECKLIST.md](PHASE2_CHECKLIST.md) records the evidence. The
remaining sections wait for the owner's answers to the questions in section 8.

Written 2026-12-15 against branch `phase-1`, while Phase 1 was still in
progress. Where this document depends on a Phase 1 change (line selection in
the line-number gutter, the inline values fix, real row indices in tables, Pin
Handout), it says so, and the detail should be rechecked against what Phase 1
actually lands.

How to read the claims in here:

- **Read** means taken from the source at the paths given.
- **Measured** means a quick experiment on one machine (macOS, Apple silicon,
  Python 3.9.6, 3.13.18 and 3.14.10). The scripts were throwaway and are not in
  the repository. Stage 0 of the debugger plan repeats them properly.
- **Unsure** means a fact about Python or a third-party tool that I believe but
  have not verified. Each one says what to check.

The product rules this proposal is held to are in `docs/PRODUCT_VISION.md`.
The one that shapes most of it: SPAWN's own features need no extra packages in
the student's environment.

## Contents

1. Visual debugger
2. Execution state: fresh Run, persistent Console, stale results
3. Examples: "Python basics" and "My first model"
4. Data explorer
5. Experiment comparison
6. Future model visualisation (plan only)
7. Explicitly deferred
8. Open questions for the owner

---

## 1. Visual debugger

### 1.1 What the student sees

The student sets a breakpoint by clicking in a narrow gutter to the left of the
line numbers, then chooses **Debug File**. The program starts as a fresh Python
process, exactly as Run does, and stops at the breakpoint.

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ ☰  Files   sudoku.py   tests.py      Continue  Over  Into  Out    Stop   │
├───────────────────────┬──────────────────────────────────────────────────┤
│ Files   Variables     │    1  def find_unassigned(board):                │
│                       │ ●  2      for row in range(9):                   │
│ Paused at line 4      │    3          for col in range(9):               │
│ in find_unassigned    │ ▶  4              if board[row][col] == 0:       │
│                       │    5                  return row, col            │
│ Arguments             │    6      return None                            │
│  board   list[9]      ├──────────────────────────────────────────────────┤
│ Local variables       │ Output   Metrics   Check                         │
│  row     0            │ Debug · fresh Python · sudoku.py                 │
│  col     2   was 1    │ Checking the first puzzle                        │
│                       │                                                  │
│ Loop at line 3        │                                                  │
│  pass 3               │                                                  │
│                       │                                                  │
│ Call stack            │                                                  │
│  find_unassigned  4   │                                                  │
│  solve           12   │                                                  │
│  <module>        31   │                                                  │
├───────────────────────┴──────────────────────────────────────────────────┤
│ Paused · Python 3.13 · .venv                    Ln 4, Col 5 · 40 chars   │
└──────────────────────────────────────────────────────────────────────────┘
```

While the program is paused the student sees:

| Thing                  | How it is shown                                                                                                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current line           | A full-width highlight and a marker in the breakpoint gutter. The editor scrolls to it and opens the file if the line is in another of the student's files.                            |
| Local variables        | Name and a one-line summary, in the same format the Variables pane uses today (`(400, 2) float64`, `DataFrame 400×5`, `list[9]`, `7`).                                                 |
| What changed           | Names whose value changed since the last stop are listed first and marked, with the previous summary beside the new one: `col 2 was 1`. New names are marked "new".                    |
| Arguments              | The parameters of the current function are grouped above the other locals.                                                                                                             |
| Return values          | After a step finishes a call, a line under the variables reads `find_unassigned returned (0, 2)`. At most the last five returns of the step are kept.                                  |
| Loop iteration         | When the current line is inside a `for` or `while` in this function: `Loop at line 3: pass 3`. Counted while the function runs; see 1.6.                                               |
| Branch taken           | After stepping from an `if`, `elif` or `while` line: `The condition on line 4 was true` or `was false, lines 5 to 5 were skipped`. Only said when both stops were observed in a row.   |
| Call stack             | The student's own functions, innermost first, each with its line. Clicking one shows that frame's variables and its line. Library frames are collapsed into one dimmed row.            |
| Breakpoints            | Dots in their own gutter. Click to add or remove. A breakpoint on a line that cannot stop (blank, comment, continuation) moves to the next line that can, and a small notice says so.  |
| Controls               | Continue, Step over, Step into, Step out, Pause (while running) and Stop, in the top bar where Run and Check sit. The Output tab stays visible, so prints appear as the student steps. |
| Stopped on an error    | An uncaught exception prints its real traceback and error card as today, then pauses at the line that raised it with the variables still inspectable. Continue lets the program end.   |
| The end of the session | Stop ends the process inside the window. When the program finishes, the layout returns to what it was before Debug File.                                                               |

Things the debugger does not do in this proposal: edit variables, evaluate
expressions typed by the student, conditional breakpoints, watch expressions,
stepping backwards, debugging more than one thread, attaching to a running
process, and debugging a console cell. Each is discussed in 1.11.

### 1.2 Implementation options

Four ways to build it.

**A. `bdb` from the standard library, driven over SPAWN's socket protocol.**
`bdb.Bdb` is the class `pdb` is built on. It already implements breakpoints
and the stepping rules (step, next, return, including generators and
exceptions). SPAWN would ship one more stdlib-only helper script that
subclasses it, runs the student's file, and exchanges JSON lines with the
frontend on the same kind of authenticated loopback socket the Interactive
Console uses (`src-tauri/src/pool/mod.rs`).

**B. A custom tracer on `sys.settrace`.** The same helper, but SPAWN writes its
own trace function and its own stepping logic instead of inheriting `bdb`'s.

**C. `sys.monitoring` (PEP 669, Python 3.12 and later) with a `sys.settrace`
fallback for 3.9 to 3.11.** Two engines behind one interface. On 3.12+ the
tracer asks only for the events it needs, on the code objects it needs, so code
that is not being stepped runs at close to full speed.

**D. `debugpy` and the Debug Adapter Protocol.** The debugger VS Code uses.
SPAWN would write a DAP client in TypeScript and either require `debugpy` in the
student's interpreter or ship a copy.

| Criterion                                 | A. `bdb` over the socket                                                                                                                                                                                                 | B. Custom `sys.settrace` tracer                                                                                                    | C. `sys.monitoring` + settrace fallback                                                                                                                                 | D. `debugpy` + DAP                                                                                                                                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Python 3.9 to 3.14                        | All. `bdb` is in every version. On 3.14 `Bdb` also accepts `backend="monitoring"` (checked: the parameter exists on 3.14.10 and not on 3.13.18).                                                                         | All.                                                                                                                               | Monitoring on 3.12, 3.13, 3.14; settrace on 3.9, 3.10, 3.11. Two code paths to keep correct across six versions. The event set changed between 3.13 and 3.14 (see 1.3). | Unsure. I believe current releases support 3.9 and later and gain support for a new Python some time after it ships. Verify the supported range, and 3.14 in particular, on PyPI before considering it.                                                        |
| Overhead in a normal Run                  | None. Run does not load the helper.                                                                                                                                                                                      | None.                                                                                                                              | None.                                                                                                                                                                   | None.                                                                                                                                                                                                                                                          |
| Overhead in a debugged run (not stepping) | Measured with the settrace back end: about 10× to 20× on a pure-Python loop, about 4× on code that spends its time in library Python, roughly 50× on a bare `n += 1` loop. About 1.0× with the 3.14 monitoring back end. | Same order as A. A hand-tuned tracer can be perhaps 2× faster than `bdb`'s dispatch, not 10×.                                      | Close to 1× on 3.12+ when written carefully. Same as B on 3.9 to 3.11.                                                                                                  | Low on 3.12+ (I believe it uses `sys.monitoring` there; verify). On older versions it relies on compiled speed-ups shipped per platform and Python version, with a slower pure-Python fallback.                                                                |
| Packages in the student's environment     | None. Stdlib only.                                                                                                                                                                                                       | None.                                                                                                                              | None.                                                                                                                                                                   | Either `pip install debugpy` into the student's environment, which breaks SPAWN's rule, or SPAWN bundles a copy and puts it on `PYTHONPATH`. Bundling adds several megabytes to an app that is under 6 MB (verify the size), and third-party code to maintain. |
| License                                   | PSF (stdlib, nothing shipped).                                                                                                                                                                                           | Ours.                                                                                                                              | Ours.                                                                                                                                                                   | `debugpy` is MIT. Unsure about the `pydevd` code inside it, which I believe is under the Eclipse Public License. Verify before bundling it in an MIT app.                                                                                                      |
| Complexity in this codebase               | Lowest. About 400 lines of Python that we own. The transport, the process launch and the variable summariser exist.                                                                                                      | Medium. We own the stepping rules, which are where debuggers have their subtle bugs (generators, exceptions unwinding, `finally`). | Highest of the self-written options. Two engines, and the monitoring one must manage events per code object and re-enable them correctly.                               | Medium to high. No tracer to write, but a DAP client, session lifecycle, and mapping DAP's variable model onto SPAWN's. DAP uses the same `Content-Length` framing as LSP, so `src-tauri/src/lsp/` could carry it.                                             |
| Threads                                   | Debugs the thread that runs the script. Other threads keep running, also while paused.                                                                                                                                   | Same, unless we add `threading.settrace`.                                                                                          | Monitoring events are process-wide, so other threads can be seen. More to get right.                                                                                    | Full multi-thread debugging.                                                                                                                                                                                                                                   |
| `async` code                              | Stepping inside a coroutine works; `bdb` has rules for generators and coroutines. Step over an `await` should stay in the same coroutine. Needs a fixture test on each version.                                          | We would have to write those rules.                                                                                                | We would have to write those rules twice.                                                                                                                               | Handled.                                                                                                                                                                                                                                                       |
| C extensions (numpy, torch)               | Trace functions never see inside C code, so numpy and torch run at full speed. A pause or a breakpoint takes effect when control returns to a Python line. Python-level library code pays the per-call cost above.       | Same.                                                                                                                              | Same for C code. Library Python code runs at full speed on 3.12+.                                                                                                       | Same for C code.                                                                                                                                                                                                                                               |
| `input()` in a debugged run               | Unchanged. Standard input and output are the same pipes Run uses; the protocol is on the socket. The answer box works as it does today.                                                                                  | Same.                                                                                                                              | Same.                                                                                                                                                                   | Works only if SPAWN launches the program itself and keeps the pipes. DAP's "integrated terminal" launch mode must be avoided.                                                                                                                                  |
| matplotlib in a debugged run              | Unchanged. The debugged process gets `MPLBACKEND=module://spawn_run_backend` like any Run, and `plt.show()` puts the chart in the Output tab.                                                                            | Same.                                                                                                                              | Same.                                                                                                                                                                   | Same, with the same launch condition as `input()`.                                                                                                                                                                                                             |
| Windows, macOS, Linux                     | Pure Python and a loopback socket, like the console helper. Windows needs case-insensitive path matching for breakpoints (`bdb.canonic` uses `normcase`).                                                                | Same.                                                                                                                              | Same.                                                                                                                                                                   | Supported on all three. The compiled speed-ups are per platform and architecture.                                                                                                                                                                              |
| Control over what a student sees          | Full. The summaries, "what changed", loop and branch notes are ours.                                                                                                                                                     | Full.                                                                                                                              | Full.                                                                                                                                                                   | Limited by what DAP carries. Variables arrive as strings produced by `debugpy`'s own repr rules. "What changed", loop passes and branch notes would be computed in the frontend from those strings, or need custom DAP requests.                               |
| Learning value                            | The student sees standard debugger concepts (breakpoint, step over, step into, step out, call stack). A curious student can open the helper and read a small `bdb` subclass, the same class `pdb` uses.                  | Same concepts.                                                                                                                     | Same concepts.                                                                                                                                                          | Same concepts, and identical behaviour to VS Code, which some students will use later.                                                                                                                                                                         |
| Ceiling                                   | Good for one-thread student programs. Conditional breakpoints are available in `bdb`. Not a path to attach, remote or multi-process debugging.                                                                           | Whatever we write.                                                                                                                 | Whatever we write.                                                                                                                                                      | Everything a professional debugger does.                                                                                                                                                                                                                       |

#### What was measured

`examples/tour/train.py` with its `time.sleep(0.08)` removed, and a small
script that spends its time in `statistics.stdev` and `json` (library code
written in Python). Each ran to a breakpoint on its last line. Best of three.

| Python  | Script        | Plain | `bdb`, settrace back end | `bdb`, monitoring back end |
| ------- | ------------- | ----: | -----------------------: | -------------------------: |
| 3.9.6   | training loop | 13 ms |           140 ms (10.8×) |              not available |
| 3.9.6   | library-heavy | 95 ms |            466 ms (4.9×) |              not available |
| 3.13.18 | training loop |  9 ms |           184 ms (19.6×) |              not available |
| 3.13.18 | library-heavy | 55 ms |            220 ms (4.0×) |              not available |
| 3.14.10 | training loop | 11 ms |           199 ms (18.6×) |               11 ms (1.0×) |
| 3.14.10 | library-heavy | 54 ms |            229 ms (4.2×) |               55 ms (1.0×) |

Two more observations from the same session:

- A bare loop (`while n < 30_000_000: n += 1`) ran in about 0.7 s untraced. Under
  the settrace back end it advanced about 150,000 to 200,000 passes in 0.2 s,
  which extrapolates to roughly 40 s. This is the worst case: a line that does
  almost nothing, traced every time.
- With the settrace back end and line tracing kept on in the student's own
  files, a second thread could pause that tight loop by calling `set_step()`
  on the debugger object. It stopped within the 0.2 s the test waited, on all
  three versions. With the 3.14 monitoring back end the same call did **not**
  pause the loop; it ran on to the breakpoint. One monitoring configuration I
  tried (forcing line events on for every line of the student's file) was
  slower than settrace, 730 ms against 220 ms. I did not investigate why. So
  the monitoring back end is fast for run-to-breakpoint, and Pause on it is an
  open problem that needs its own design.

What these numbers mean for a student: in absolute terms the training example
goes from 13 ms to under 200 ms of computation, which nobody notices. The
slowdown matters when a student sets a breakpoint _after_ a long pure-Python
computation. A loop that takes 5 s under Run can take a minute or more under
the settrace back end.

### 1.3 Recommendation

**Build option A: a `bdb` subclass in a stdlib-only helper, on the settrace
back end for every supported Python, driven over the socket protocol. Keep the
tracing engine behind a small interface so a `sys.monitoring` engine can be
added for 3.12+ later, if measurements with real coursework say it is needed.**

Reasons:

1. **It meets the dependency rule with nothing to weigh.** Stdlib only, like
   `pool.py`. Option D cannot meet it without bundling a large third-party
   package into a small app.
2. **It is the least code we own in the riskiest area.** The stepping rules are
   where a debugger goes subtly wrong: stepping over a line that raises,
   stepping out of a generator, `finally` blocks. `bdb` has had those rules
   exercised by every `pdb` user for decades. Options B and C re-implement
   them, C twice.
3. **One engine on six Python versions.** The same code path on 3.9 and 3.14
   means one set of behaviours to document and test. SPAWN supports 3.9
   because Apple's system Python is 3.9; an engine that is best on 3.12+ and
   second-class below it would make the most common "no setup" Mac the worst
   experience.
4. **The features that matter for learning do not depend on the engine.**
   Locals, "what changed", arguments, return values, loop passes, branch notes
   and the call stack are all computed from the paused frame and from line
   events in the student's own files. A faster engine adds none of them.
5. **The performance cost lands where students rarely are.** numpy, pandas and
   torch do their work in C, which no trace function slows down. The cost is
   on long pure-Python loops in a debugged run, and Run itself is never
   affected. The UI can say so plainly: "Debugging runs your program more
   slowly than Run."
6. **The fast path exists and is not thrown away.** On 3.14 `bdb` itself offers
   a monitoring back end that measured 1.0×. If the settrace cost turns out to
   hurt, the upgrade is an engine swap behind the interface, not a rewrite.
   For 3.12 and 3.13 that means either writing a small monitoring engine
   (option C, scoped to those versions) or, possibly, carrying a copy of 3.14's
   `bdb` monitoring code in the helper. **Unsure** whether that code runs
   unchanged on 3.12 and 3.13: 3.14 added `BRANCH_LEFT` and `BRANCH_RIGHT`
   events that 3.13 does not have (checked on 3.13.18 and 3.14.10), and the
   stdlib is under the PSF license, which needs a notice if copied. Verify both
   before planning on it.

Why not the others:

- **B** has the cost of A (settrace speed) and the risk of C (our own stepping
  rules) with no benefit over either.
- **C** is the right design if speed in debugged runs were the main
  requirement. It is not, yet. It is also the option where my own quick test
  shows an unsolved problem (Pause), so it should follow a spike and not lead.
- **D** is the right design for a general-purpose IDE.
  `docs/ARCHITECTURE.md` and `docs/RESEARCH.md` still name it as the plan
  ("Phase 4: debugger over DAP with debugpy"). I recommend changing that plan.
  SPAWN's debugger is a teaching instrument for one student, one process and
  one thread, and what makes it worth building ("what changed", loop passes,
  the same summaries as the Variables pane) is exactly the part DAP does not
  carry. `docs/RESEARCH.md` already says SPAWN does not chase debugging parity
  with VS Code or PyCharm.

**What would change my mind:**

| If this turns out to be true                                                                                                                                                  | Then                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Stage 0 measurements on real coursework (a pandas script, a small torch loop, a scikit-learn fit) show debugged runs more than about 3× slower than Run to reach a breakpoint | Bring the monitoring engine for 3.12+ forward from "later" into stage 2.                                       |
| The owner raises the minimum Python to 3.12                                                                                                                                   | Build on `sys.monitoring` only (option C without the fallback). It becomes the simplest fast option.           |
| Cross-thread Pause cannot be made reliable on Windows with the settrace back end                                                                                              | Pause needs a different mechanism there (see 1.5), and if none works, a custom tracer (B) for that one reason. |
| The owner wants conditional breakpoints with arbitrary expressions, watch expressions, multi-thread debugging, attach, or remote debugging within the next year               | Option D. Those are what `debugpy` is for, and bundling it becomes worth its size.                             |
| `bdb` shows version-specific bugs in the fixture suite that we cannot work around in the subclass                                                                             | Option B for the affected behaviour, keeping the protocol and UI.                                              |

### 1.4 Process model

**A debugged run is a fresh process on the Run path, not the console helper.**

| Question                 | Fresh process (recommended)                                                                 | Inside the Interactive Console                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| What is being debugged   | The saved file, from the top, as F5 and Check run it. The program the student will hand in. | A cell, against whatever the console happens to hold.                                        |
| Stop                     | Always safe: kill the process tree, as Run's Stop does. Nothing else is lost.               | Killing loses every variable and the loaded data. Interrupting can leave state half-changed. |
| Infinite loop, hang in C | Stop kills it.                                                                              | The console must be restarted.                                                               |
| Complexity               | The console is untouched.                                                                   | `pool.py` gains a tracer in its exec path and a paused state in its main loop.               |
| `input()` and charts     | Same pipes and the same matplotlib backend as Run.                                          | Console rules (Agg, figures harvested after the cell).                                       |

Debugging a cell in the console is a reasonable later addition ("Debug Cell"),
and the helper is written so `pool.py` could load the same tracer module from
beside itself, the way it loads `pool_health.py`. It is not in the staged plan.

How the pieces fit:

```text
frontend                      Rust host                      Python child
src/debug/session.ts          src-tauri/src/debug/mod.rs     spawn_debug.py (stdlib only)
  │  debug_start ────────────▶ bind 127.0.0.1:0, token ─────▶ python -u spawn_debug.py file.py
  │                            launch() from proc/            │  connect, send token
  │◀─ ProcEvent (stdout, stderr, exit), paced and acked ──────│  stdout / stderr pipes
  │──  proc_write (answers to input()) ──────────────────────▶│  stdin pipe
  │◀─ JSON lines: ready, paused, running, exited ─────────────│  socket
  │──  JSON lines: breakpoints, continue, step, pause ───────▶│  socket (reader thread)
```

- **Rust.** A new `debug_start` command, next to `pool_start`. It needs what
  `pool_start` does (write the helper to the cache dir, bind a loopback port,
  make a token, launch through `proc::launch`, accept one connection, check the
  token, pump JSON lines) with three differences: `flow_control: true` so
  output is paced like Run, `python_path` set to the Run support folder so the
  chart backend imports, and `MPLBACKEND=module://spawn_run_backend` instead of
  `Agg`. The clean way is to move the accept-and-pump part of
  `src-tauri/src/pool/mod.rs` (`serve`, `token`, `write_if_changed`) into a
  shared module and call it from both. Rust still never interprets the
  protocol. `ProcRegistry::kill_all` already covers the child at quit because
  it is launched through `launch`.
- **Python.** `src-tauri/src/debug/spawn_debug.py`, embedded with
  `include_str!` like `pool.py`. It connects, sets `sys.argv` to
  `[file, ...]`, puts the file's folder first on `sys.path`, builds a fresh
  `__main__` module with `__file__` set, and runs the compiled file under the
  `bdb` subclass. Tracebacks are printed to stderr with the helper's own frames
  removed (as `Pool.error_payload` does for the console), and the process exits
  with the code plain Python would use, so the existing traceback parser,
  error cards and "Ended with an error" line work unchanged.
- **Frontend.** The session reuses the Run controller's lifecycle. Today
  `startRun` in `src/spawn/controller.ts` builds
  `{ program, args: ["-u", path], cwd }`, starts the timer, feeds `OutputModel`
  and `MetricsModel`, routes stdin and handles Exit. A debugged run should go
  through the same function with a `mode: "run" | "debug"` argument, so there
  is one status signal, one Stop, one answer box and one place that records
  the run. `src/debug/` adds the socket client and the paused state on top.

**Unsure:** `multiprocessing` with the spawn start method (the default on macOS
and Windows) re-imports the main module in each worker. `pdb` and `runpy` handle
this by installing the script as `__main__`; the helper should do the same, and
a fixture with `multiprocessing.Pool` must confirm it on macOS and Windows.
Worker processes are never debugged.

### 1.5 Wire protocol

JSON lines on the socket, the same framing as the console. Requests from the
frontend carry an `id` when they expect a reply.

Frontend to helper:

| Message           | Fields                                    | Meaning                                                                                            |
| ----------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `set_breakpoints` | `file`, `lines[]`                         | Replace every breakpoint in one file. Sent before `start` and whenever the student toggles one.    |
| `start`           | `stopOnEntry`                             | Begin running the file. With `stopOnEntry` the first stop is the first line.                       |
| `continue`        |                                           | Run to the next breakpoint or the end.                                                             |
| `step_over`       |                                           | Run to the next line in this function, or in the caller when this function returns.                |
| `step_into`       |                                           | Like step over, but stop inside a function of the student's own that the line calls.               |
| `step_out`        |                                           | Run until the current function returns.                                                            |
| `pause`           |                                           | Stop at the next line of the student's code.                                                       |
| `frame`           | `id`, `frame`                             | Variables of a frame further down the stack. Asked for when the student clicks it.                 |
| `expand`          | `id`, `frame`, `path[]`, `start`, `count` | One page of the items of a list, tuple, dict or set, or the fields of an object. Bounded; see 1.7. |
| `configure`       | `limits`, `userRoots[]`                   | Size limits, and which folders count as the student's own code.                                    |

Helper to frontend:

| Message       | Fields                                                                                                                    | Meaning                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `ready`       | `python`, `pid`, `engine`                                                                                                 | Connected. `engine` is `"settrace"` for now.                                                      |
| `breakpoints` | `file`, `lines[{asked, actual}]`                                                                                          | Where each breakpoint really is. `actual` is null when the file has no line that can stop there.  |
| `running`     | `seq`                                                                                                                     | The program is executing again.                                                                   |
| `paused`      | `seq`, `reason`, `file`, `line`, `function`, `stack[]`, `args[]`, `locals[]`, `returned[]`, `loop`, `branch`, `truncated` | Stopped. `reason` is `breakpoint`, `step`, `pause`, `entry` or `exception`.                       |
| `result`      | `id`, `data`                                                                                                              | Reply to `frame` or `expand`.                                                                     |
| `exited`      | `code`                                                                                                                    | The script ended. The process exit still arrives as a `ProcEvent`.                                |
| `error`       | `message`                                                                                                                 | Something went wrong in the helper itself. Shown as a notice; the run continues untraced or ends. |

Each variable in `args[]` and `locals[]` is the console's existing
`VariableInfo` (`src/pool/protocol.ts`) plus four fields: `changed` (`"new"`,
`"changed"` or null), `was` (the previous summary, when changed),
`expandable`, and `partial` (true when the summary was cut short by a limit).
A stack entry is `{ index, function, file, line, user }`.

There is no `stop` message. Stop is `proc_kill`, exactly as for Run. That is
the "safe stop inside the window": it cannot hang, and it is the behaviour the
student already knows. It does not run `finally` blocks, which is also true of
Run's Stop today (`POLISH_AUDIT.md`, "Later": "Stop that lets cleanup code
run"). If that is fixed for Run, the debugger inherits it.

**Pause.** The reader thread in the helper receives `pause` and sets a flag on
the debugger object. Because line tracing stays on in the student's own files
during a debugged run, the next line event sees the flag and stops. Measured
working on macOS on 3.9, 3.13 and 3.14. If the program is inside a long C call,
`time.sleep` or `input()`, the pause takes effect when it returns to a line of
the student's code; the status reads "Pausing at the next line of your code…"
until then. **To verify on Windows and Linux**, and it is the first thing
stage 0 checks.

### 1.6 Stepping, output pacing and `input()`

**Output while stepping.** Output is not part of the protocol. It travels on
the stdout and stderr pipes with flow control on, and the frontend acknowledges
each batch after drawing it (`child::Flow` in `src-tauri/src/proc/child.rs`,
`output.whenFlushed(ack)` in `src/spawn/controller.ts`). Nothing changes there.

The pipes and the socket are separate channels, so a `paused` message can
arrive before the last thing the step printed. Two measures:

1. The helper flushes `sys.stdout` and `sys.stderr` before it sends `paused`,
   as `Pool.emit_display` does before a display.
2. If "what this step printed" needs to be exact (stage 3), the helper writes a
   private escape sequence carrying the step number to stdout before pausing.
   The frontend already strips one such sequence for charts
   (`\x1b]7770;sp-chart;` in `src/spawn/figures.ts`); a second kind,
   `sp-step`, tells the frontend that all output up to that step has arrived.

**A program that floods.** Pacing makes the child block on its own pipe. A
blocked `print` cannot reach the tracer, so Pause waits until the frontend has
drawn the backlog. Stop does not wait: it kills the process and discards what
is queued, as today.

**`input()`.** Standard input is the same pipe Run uses, so the answer box and
`proc_write` work unchanged. Stepping over a line that calls `input()` looks
like this: the state becomes running, the question appears with the answer box,
the student answers, the step completes, and the program pauses on the next
line.

One change is needed. The answer box appears when an unfinished output line
has been quiet for 150 ms (`PROMPT_QUIET_MS` in `src/spawn/controller.ts`).
While the program is paused after `print("Total:", end="")`, that rule would
show an answer box for a program that is not reading. The session must tell
`OutputModel` that the program is paused, and the box is hidden until it runs
again.

**Charts.** `plt.show()` under the debugger goes through
`spawn_run_backend.py` as in any Run and returns at once, so stepping over it
shows the chart in the Output tab and pauses on the next line. The backend
module is not the student's code, so Step into never enters it.

**The student's own code only.** A file counts as the student's when it is
under the project root or the script's folder and not under the interpreter's
`site-packages` or standard library. This is the same idea as the traceback
rule in `src/errors/frames.ts`, computed in the helper from `sysconfig` paths
plus the `userRoots` the frontend sends. Step into a library function behaves
as Step over. Library frames in the stack are shown dimmed and collapsed.

**Loop passes and branches.** Both are observations, never inferences.

- The helper parses each of the student's files once with `ast` and records
  which lines are loop headers and where each `if`, `for` and `while` body and
  `else` begins and ends.
- _Loop passes_: for each live frame, a small counter per loop-header line,
  incremented when a line event fires on the header. The count is dropped when
  the frame returns, so memory is bounded by stack depth times loops per
  function. **To verify** in the fixture suite: that every supported version
  fires a line event on the header once per pass for both `for` and `while`.
  If a version does not, the note is hidden on that version instead of
  showing a wrong number.
- _Branch taken_: only after a single step from a header line to the next stop
  in the same frame. If the next line is inside the body, the condition was
  true. If it is past the body, it was false. After Continue, or a step that
  crossed a call the student stepped into, nothing is claimed.

### 1.7 Summarising variables safely and cheaply

One summariser for the console and the debugger. Today it is
`Pool.variable_info` in `src-tauri/src/pool/pool.py`, a method that only uses
`self` for the `changed` set. The proposal is to make it a module-level
function, and have `spawn_debug.py` load `pool.py` from the cache folder as a
module (it has a `__main__` guard and imports only the stdlib), the way
`pool.py` loads `pool_health.py`. The student then sees the same summary for
`x` in the Variables pane, in the hover card, beside the code and in the
debugger.

That function is not yet safe enough for a debugger. Read from the source, it
has three weaknesses that matter more when it runs at every step on arbitrary
frames:

1. `safe_repr(value)` calls the object's `__repr__` with no limit on time or
   size. It guards against exceptions only.
2. `hasattr(value, "shape")` and `hasattr(value, "columns")` run arbitrary
   `__getattr__` and property code on objects that are not arrays or frames.
3. There is no overall budget. A frame with thousands of locals, or one very
   slow object, stalls the pause.

Rules for the shared summariser:

| Rule                             | Detail                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dispatch on exact type first     | `None`, `bool`, `int`, `float`, `complex`, `str`, `bytes`, `list`, `tuple`, `set`, `frozenset`, `dict`, `range` are handled by type identity, with no attribute lookups and no user code.                                                                                                                                                                               |
| Known libraries by module name   | numpy, pandas, polars, torch and jax values are recognised by `type(value).__module__` and only when that library is already in `sys.modules` (the pattern `torch_device` uses). Shape, dtype and device are read. No statistics, no `.item()` on anything but a 0-d value.                                                                                             |
| No user `__repr__` by default    | An instance of a class defined in the student's code shows as its class name and its fields, read from the instance `__dict__` without calling methods. `__repr__` is not called.                                                                                                                                                                                       |
| Unknown library objects          | Class name only. A "Show repr" action on the row calls `repr()` once, on request, with the result cut at 10,000 characters (`MAX_TEXT`). The student chose to run it.                                                                                                                                                                                                   |
| Size bounds per value            | Strings: first 80 characters and the length. Integers with more than 40 digits: digit count, not the digits. Containers: type and length, never their contents, until expanded.                                                                                                                                                                                         |
| Depth bounds                     | A summary never recurses. Expanding a container returns one page of 100 items, each summarised by the same rules. Expansion depth is capped at 6 levels from the variable.                                                                                                                                                                                              |
| Count bound                      | At most 200 variables per frame are summarised (`MAX_VARIABLES` is 500 in the console; a paused frame can afford less). The rest are reported as a count: "and 340 more".                                                                                                                                                                                               |
| Time budget                      | 50 ms per pause for all summaries together, checked between variables. When it runs out, the remaining variables are sent with `partial: true` and their type only. The `paused` message carries `truncated: true` and the pane says "Some values were not summarised to keep stepping fast."                                                                           |
| Message size                     | A `paused` message is capped at 256 KB. Over that, summaries are dropped from the end and `truncated` is set.                                                                                                                                                                                                                                                           |
| Never keep the student's objects | "What changed" compares fingerprints, not objects: for each name, `id(value)`, the type, and the summary string. Small flat containers (up to 50 items of primitive type) also contribute a hash of their items so `scores[0] = 5` is seen. Nothing in the tracer holds a reference to a local after the program resumes, so debugging never keeps a large array alive. |

A real timeout on a C-level `repr` is not possible from the same thread
without killing the process, which is why the default is not to call it at
all. For the "Show repr" action the guard is that it is explicit, it is one
value, and Stop still works.

"Changed" therefore has a precise meaning that the UI should state in a
tooltip: the name now refers to a different object, or its summary differs, or
it is a small list or dict whose items differ. A change deep inside a large
container that keeps the same length is not detected and is not claimed.

### 1.8 Bounded history and zero overhead when not debugging

**No trace is recorded.** The debugger keeps:

- the current paused state;
- the fingerprints from the previous stop, for "what changed";
- loop counters for live frames;
- in the frontend only, a ring of the last 50 stops the student actually saw
  (file, line, function, and the names that changed with before and after
  summaries), shown as "Recent steps". It is a list to read, not a time
  machine: there is no stepping backwards. It is cleared when the next debug
  session starts.

Lines that execute between two stops leave nothing behind except loop counts.
A training run of a million lines under Continue uses the same memory as one
of ten lines.

**Zero overhead when not debugging.**

- Run is untouched: `startRun` still launches `python -u file.py`. The helper
  is not on the path and is never imported.
- Breakpoints are editor state. A file with breakpoints runs under F5 exactly
  as one without. See question 2 in section 8 for whether F5 should say so.
- The console is untouched. `pool.py` gains nothing in its exec path.
- The breakpoint gutter is one CodeMirror gutter with a marker per breakpoint
  line. It adds no per-keystroke work beyond mapping a small range set.

### 1.9 Where it goes in the window

The window today: a top bar (☰, Files, tabs, Run or Stop, Check), a left
sidebar with two tabs (Files, Variables; `src/ui/Sidebar.tsx`), the editor,
and the results beside or below the code with three tabs (Output, Metrics,
Check; `src/output/OutputPanel.tsx`). Phase 1 adds a handout that can be pinned
on the left.

| Placement                                          | For                                                                                                                                                         | Against                                                                                                                                |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **The Variables tab in the sidebar** (recommended) | Variables already live there, in the same row format. Output stays visible while stepping, so the student watches prints and the answer box. No new region. | The sidebar is narrow. It competes for the left edge with Files and, after Phase 1, a pinned handout.                                  |
| A fourth results tab, "Debug"                      | Wider. Next to the output.                                                                                                                                  | It hides Output exactly when the student wants to watch it. In the stacked layout it is short.                                         |
| A new pane on the right                            | Everything visible at once.                                                                                                                                 | A third column. With Files, a pinned handout and results beside the code, the editor is squeezed out, which Phase 1 worked to prevent. |

Recommended design:

- **Variables tab.** When a debug session is paused, the Variables tab shows
  the debugger's view: a header ("Paused at line 4 in `find_unassigned`"),
  Arguments, Local variables, the loop and branch notes, the last return
  values, and the call stack at the bottom. A line at the top says which Python
  process it describes ("This program" against "Interactive Console"), because
  the same tab normally lists console variables and the two must not be
  confused. When the session ends it returns to the console's list. If the
  sidebar was hidden, Debug File shows it on this tab and hides it again
  afterwards.
- **Controls.** While a debug session is active, the Run button's place in the
  top bar holds Continue (or Pause while running), Step over, Step into, Step
  out and Stop. Check is disabled with a tooltip. All five are commands in the
  registry and entries in ☰ › Run.
- **Editor.** A breakpoint gutter to the left of the line numbers. Phase 1
  gives the line-number gutter to line selection (click, drag, double-click),
  so breakpoints must have their own gutter, as the Phase 1 brief already
  anticipates. The current line gets a line decoration and a gutter marker.
  Stage 3 adds the changed values at the ends of the lines that changed them,
  using the decoration code in `src/editor/inlineValues/decorations.ts` with a
  separate source, labelled as a value observed at that step. That is the
  "known execution location" the Phase 1 inline values fix leaves for Phase 2.
- **Results.** The Output tab's run line reads "Debug · fresh Python ·
  sudoku.py" (see section 2 for the labels).
- **Status bar.** The run state reads "Paused" or "Debugging".

**The single editor view.** SPAWN mounts one `EditorView` and swaps an
`EditorState` per file (`src/editor/documents.ts`, `createEditor.ts`). So
breakpoints cannot live only in a view. The proposal: a store keyed by path
(`src/debug/breakpointStore.ts`, shaped like `src/editor/inlineValues/store.ts`)
holding line numbers for every file, plus a `StateField` with a range set in
each open document's state so breakpoints move with edits. The field writes
back to the store on change. A file that is not open keeps its stored line
numbers. Breakpoints are saved with the session in the app's own settings
store, not in the student's project folder.

**Editing while paused.** The process runs the file as it was saved when the
session started. If the student edits it, the current-line highlight could
point at the wrong text. The session records the document version at start;
after an edit the pane shows "You changed this file. The debugger is still
running the version from when it started. Stop and debug again to use your
changes." Stepping stays allowed.

### 1.10 Keyboard shortcuts

SPAWN's existing keys: F5 Run, Shift+F5 Stop, F6 Check, F12 Go to definition,
Shift+F12 Find references. Proposed, following the keys VS Code and Visual
Studio use so the habit carries over:

| Action            | Key                              | Note                                                                                                                                    |
| ----------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Toggle breakpoint | F9                               | Free today.                                                                                                                             |
| Debug File        | Ctrl+F5 (to be decided)          | See question 2 in section 8. Thonny and Spyder use Ctrl+F5 for Debug; VS Code uses it for "run without debugging", the opposite.        |
| Continue          | F5 while paused                  | F5 keeps meaning "go". When no debug session is active it is Run, as now.                                                               |
| Step over         | F10                              | Free today.                                                                                                                             |
| Step into         | F11                              | Free today. On macOS F11 is taken by "Show Desktop" unless the student changed it, so the menu and buttons must be enough on their own. |
| Step out          | Shift+F11                        |                                                                                                                                         |
| Pause             | F6 is taken; no key, button only | Rarely needed. A key can be added if asked for.                                                                                         |
| Stop              | Shift+F5                         | Already Stop for Run.                                                                                                                   |

**Unsure:** the Thonny and Spyder keys in the table are from memory; check
both. VS Code also has non-function-key alternatives for stepping on macOS
that I do not remember reliably; check its default keybindings before
choosing macOS alternates. `POLISH_AUDIT.md` also lists, unverified, that F5
may reload the page in the Windows webview; that must be confirmed fixed
before F5 doubles as Continue.

### 1.11 Failure modes

| Situation                                                                          | What happens                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The program hangs inside C code (`model.fit`, a huge matrix product, `time.sleep`) | Pause cannot take effect until the call returns. The status says "Pausing at the next line of your code…". After 3 s it adds "The program is busy inside a library call. Stop ends it." Stop always works.                          |
| An infinite loop in the student's code                                             | Pause stops at the next line, which is the useful case: the student sees which loop and which values. Stop also works.                                                                                                              |
| An infinite loop that prints                                                       | Output is paced as in Run. Pause waits for the backlog to draw. Stop does not.                                                                                                                                                      |
| Huge locals (a 4 GB array, a 10-million-item list)                                 | Summaries read shape or length only. No copy, no statistics, no repr. The time budget and message cap bound the rest.                                                                                                               |
| Thousands of locals                                                                | 200 summarised, the rest counted.                                                                                                                                                                                                   |
| A local whose class has a slow or broken `__repr__`                                | Never called unless the student asks for it on that row.                                                                                                                                                                            |
| The helper cannot connect within 20 s                                              | Same message path as the console ("did not start… check that the selected Python works"), with the word Debug. The process is killed.                                                                                               |
| The socket drops while the program runs                                            | The program continues untraced and its output still streams. A notice says the debugger lost contact and offers Stop.                                                                                                               |
| A bug in the tracer raises inside the trace function                               | The helper catches it, sends `error`, removes the trace function and lets the program finish untraced. A tracer bug must never change what the student's program does.                                                              |
| The student's program calls `sys.settrace` or `breakpoint()`                       | `sys.settrace(None)` from the program disables debugging for the rest of the run; a notice says so. `breakpoint()` is routed to a pause at that line by setting `sys.breakpointhook`, so it does not open `pdb` on the pipes.       |
| The program starts threads                                                         | Only the main thread is debugged. Other threads keep running while it is paused, and their output keeps arriving. The pane says so the first time a second thread is seen.                                                          |
| The program starts processes (`multiprocessing`, DataLoader workers)               | Children are not debugged. Stop kills the whole tree, as for Run.                                                                                                                                                                   |
| A breakpoint in a file that is never imported                                      | It is never hit. No error. The gutter dot stays.                                                                                                                                                                                    |
| The file has a syntax error                                                        | The helper compiles before tracing. The real `SyntaxError` is printed and the run ends as it would under Run.                                                                                                                       |
| The student closes the tab, the project or the app                                 | The session is stopped like a Run. Quit asks first, as it does for a running program.                                                                                                                                               |
| Very deep recursion                                                                | The stack list shows the innermost 50 frames and a count. The recursion limit is unchanged; the tracer adds one Python frame per event, so a program right at the limit may hit it slightly earlier. The traceback is the real one. |

Deliberately not included, with the reason:

- **Editing variables and evaluating expressions.** They run arbitrary code in
  a paused program and make it easy to "fix" a run that the file would not
  reproduce. The console is the place to experiment. Hover and inspection in
  SPAWN already refuse to evaluate anything but dotted names
  (`Pool.inspect`); the debugger keeps that rule.
- **Conditional breakpoints.** `bdb` supports them, and they are the first
  thing to add if students ask. Left out of the first stages to keep the
  gutter a single click.
- **Stepping backwards.** It needs a recorded trace, which the brief rules out.

### 1.12 Staged delivery

Sizes are rough and assume one person. Lines include tests.

| Stage                                                                                  | Contents                                                                                                                                                                                                                                                                                                                                                              | Rough size                                                                       |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **0. Spike**                                                                           | A throwaway helper and a committed benchmark script. Measure debugged-run overhead on a pandas script, a small torch loop and a scikit-learn fit, on 3.9, 3.12 and 3.14. Confirm cross-thread Pause on Windows and Linux. Confirm `multiprocessing` under the helper. Decide whether the monitoring engine is needed.                                                 | 2 to 3 days. No product code.                                                    |
| **1. Breakpoints, Continue, Step over, locals, on a fresh run**                        | `spawn_debug.py` with the `bdb` subclass and the protocol. Shared summariser extracted from `pool.py` with the safety rules of 1.7. `debug_start` in Rust. `src/debug/` session, client and commands. Breakpoint gutter and current-line highlight. Variables tab shows locals when paused. Debug File, Continue, Step over, Stop. Paused state hides the answer box. | About 450 lines of Python, 120 of Rust, 1,400 of TypeScript. Two to three weeks. |
| **2. Call stack, Step into, Step out, arguments, return values, stop on error, Pause** | Stack list and frame switching. Step into limited to the student's code. Arguments grouped. Return values. Pause at the next line. Pausing on an uncaught exception. Expanding containers and objects.                                                                                                                                                                | About 150 lines of Python, 700 of TypeScript. One to two weeks.                  |
| **3. What changed, loops, branches**                                                   | Fingerprints and the `changed` / `was` fields. Loop pass counters and branch notes from `ast`. Recent steps ring. Changed values beside the code at the step that changed them. The `sp-step` output marker.                                                                                                                                                          | About 200 lines of Python, 700 of TypeScript. One to two weeks.                  |
| **Later, only on evidence**                                                            | A `sys.monitoring` engine for 3.12+. Conditional breakpoints. Debug Cell in the console.                                                                                                                                                                                                                                                                              | Not sized.                                                                       |

Each stage is shippable on its own and ends with `npm run check`, a release
build and the manual checks below.

Files that change or are added:

| Area         | Files                                                                                                                                                                                                                                                                                              |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rust         | New `src-tauri/src/debug/mod.rs` and `spawn_debug.py`. `src-tauri/src/pool/mod.rs` (share the socket code). `src-tauri/src/lib.rs` (handler list).                                                                                                                                                 |
| Python       | `src-tauri/src/pool/pool.py` (`variable_info` becomes a module-level function with the rules of 1.7; `Pool.variables` calls it). New `src-tauri/src/debug/debug_test.py`.                                                                                                                          |
| IPC          | New `src/ipc/debug.ts`. `src/ipc/index.ts`.                                                                                                                                                                                                                                                        |
| Debug module | New `src/debug/protocol.ts`, `session.ts` (a pure state machine), `client.ts`, `commands.ts`, `breakpointStore.ts`, `DebugPane.tsx`, `DebugControls.tsx`, with tests.                                                                                                                              |
| Editor       | New `src/editor/breakpoints.ts` (gutter and state field) and `src/editor/debugLine.ts`. `src/editor/createEditor.ts` (`baseExtensions`: the breakpoint gutter goes before `prefsExtensions` so it sits left of the line numbers). `src/editor/documents.ts` (write breakpoints back to the store). |
| Run          | `src/spawn/controller.ts` (`mode` argument; paused state). `src/spawn/output.ts` (suppress the answer box while paused). `src/spawn/figures.ts` (the `sp-step` marker, stage 3). `src/spawn/commands.ts`.                                                                                          |
| UI           | `src/ui/TopBar.tsx`, `src/ui/Sidebar.tsx`, `src/pool/VariablesPane.tsx` (or a wrapper that chooses between the two views), `src/ui/StatusBar.tsx`, `src/app/appMenus.ts`, `src/app/helpDialogs.tsx`, `src/app/clutch.ts` (persist breakpoints).                                                    |
| Docs         | `docs/GUIDE.md`, `docs/ARCHITECTURE.md` (the "Phase 4: debugger over DAP with debugpy" line), `docs/RESEARCH.md` (the DAP row), `README.md`.                                                                                                                                                       |

### 1.13 Test plan

**Python tracer, on every supported version.** `debug_test.py` follows the
pattern of `src-tauri/src/pool/pool_test.py`: a small host on a local socket
starts `spawn_debug.py` under a given interpreter, drives it with protocol
messages against fixture scripts, and exits non-zero on any failed
expectation. Fixtures, each a few lines:

- a breakpoint hit, then Continue to the end; exit code 0;
- a breakpoint on a blank line, a comment and a continuation line (moved);
- Step over a call, Step into a function of the student's, Step into a library
  call (acts as Step over), Step out;
- a loop: pass counts for `for` and `while`; `break` and `continue`;
- `if` / `elif` / `else`: the branch note for each path;
- arguments, defaults, `*args`, `**kwargs`; return values including `None`;
- an uncaught exception: the real traceback on stderr with no helper frames,
  a pause with reason `exception`, exit code 1;
- an exception caught by the program: no pause;
- `input()` under Step over, with the answer written to stdin by the host;
- a generator and an `async` function stepped over and into;
- recursion 200 deep: stack truncated to 50;
- huge locals (a list of ten million integers, a 100,000-character string, an
  object whose `__repr__` sleeps for 10 s and one whose `__repr__` raises): the
  pause returns within the budget and the slow `__repr__` is never called;
- 5,000 locals: 200 summarised;
- Pause sent to a tight loop from the host;
- a second thread printing while the main thread is paused;
- `sys.settrace(None)` and `breakpoint()` called by the program;
- `multiprocessing.Pool` with two workers;
- `plt.show()` with matplotlib installed (skipped otherwise): the chart escape
  sequence appears on stdout in order.

CI does not run `pool_test.py` today (`.github/workflows/ci.yml` has no Python
job). The proposal adds one job, a matrix of Python 3.9, 3.10, 3.11, 3.12, 3.13
and 3.14 on Linux plus 3.9 and the newest on macOS and Windows, that runs both
`pool_test.py` and `debug_test.py`. This also gives the console helper the
smoke test the review asked for.

**Protocol and state machine, in Vitest.** `src/debug/session.ts` is a pure
reducer: (state, message or command) to (state, messages to send). Tests cover
every transition in the table below, messages arriving out of order (`paused`
after `exited`), a dropped socket in each state, breakpoints toggled while
running, and stale `seq` numbers being ignored.

| State    | On                         | Next state | Effect                                         |
| -------- | -------------------------- | ---------- | ---------------------------------------------- |
| idle     | Debug File                 | starting   | save, launch, send breakpoints, `start`        |
| starting | `ready` then `running`     | running    |                                                |
| starting | process exit or 20 s       | idle       | message in the Output tab                      |
| running  | `paused`                   | paused     | show line and variables, hide the answer box   |
| running  | Pause                      | pausing    | send `pause`                                   |
| pausing  | `paused`                   | paused     |                                                |
| paused   | Continue or a step command | running    | send it, clear the highlight                   |
| any      | Stop                       | stopping   | `proc_kill`                                    |
| any      | process exit               | idle       | closing line, restore layout, record the run   |
| any      | socket closed              | detached   | notice; output continues; only Stop is offered |

Breakpoint mapping through edits and the store round trip are tested against
headless CodeMirror states, as the Phase 1 gutter work does.

**Rust.** A test for the shared socket module: token accepted, wrong token
dropped, accept timeout.

**Manual checks, in the app, on macOS, Linux (Omarchy) and Windows:**

1. Debug `examples/beginner/05_loops.py`: breakpoint in the loop, Step over
   four times, watch the loop variable change and the pass count rise.
2. Debug `08_guessing_game.py`: Step over the `input()` line, answer in the
   box, confirm the program pauses on the next line and the keyboard returns
   to the editor.
3. Debug a function example: Step into, see Arguments, Step out, see the
   return value.
4. Debug `09_fix_the_mistake.py`: confirm the error card appears and the
   program pauses on the failing line with its variables.
5. Debug a script with `plt.show()`: chart in the Output tab, then the next
   line.
6. `while True: pass`: Pause stops it; Stop ends it.
7. A script that sleeps for 60 s: Pause shows the "busy" message; Stop ends it.
8. Run (F5) the same files with breakpoints set: nothing stops, timing matches
   a run without breakpoints.
9. Light and dark themes, a high-contrast theme, a narrow window, results
   beside and below, and with a handout pinned.
10. Keyboard only: set a breakpoint, start, step, stop, without the mouse.

---

## 2. Execution state: fresh Run, persistent Console, stale results

> **Status, 2026-12-15: built on branch `phase-2` (commit `7470ec8`), with
> three pieces left out. Not yet seen in the running app.** The text below is
> the proposal as written and has not been edited.
>
> **Built:** the labels for Run, a cell, a selection and the file in the
> console (2.2); "Console started. It has no variables yet."; the
> "edited since this ran" note and muted block (2.3); both state machines
> (2.4); all five commands, the two questions and the small menu on a cell's
> run button (2.5); the `clear_variables` and `state` ops in `pool.py`.
>
> **Not built:**
>
> - The word Run, Debug or Console in the results header (2.2).
> - The `Check · fresh Python · train.py` label in the Check tab (2.2). The
>   wording exists in `src/pool/labels.ts` and nothing uses it yet. The Debug
>   label waits for the debugger.
> - A tooltip on each phrase (2.2). The whole label line carries one tooltip,
>   with the sentence for its kind.
>
> **Differed from the proposal:**
>
> - "Run All Cells Above" itself now runs one cell at a time and stops at the
>   first failure, like the two restart commands.
> - Cells, selections and files sent to the console wait their turn in the
>   frontend (`src/pool/runPiece.ts`), so each label is written when its own
>   output starts. A piece still waiting when the console stops or restarts
>   is dropped.
> - The line `console ready · Python 3.12` is gone from the Output tab. The
>   Python version is in Inspect State. The status bar's "Console error" is
>   now "Console stopped".
> - Inspect State counts how many times code has run in the console (cells,
>   selections and files, failed ones included). It does not count cells.
>   The `state` op also returns the Python version, the interpreter's path
>   and the working folder.
> - Clear Variables also removes the names of imported modules (the modules
>   stay loaded), and puts every cell back to "not run".
> - The menu entries are in title case: "Restart and Run All", "Restart and
>   Run Through This Cell", "Clear Variables", "Inspect State".
> - The code is spread over more files than listed: `labels.ts`,
>   `cellState.ts`, `execTracker.ts`, `runPiece.ts`, `stateCommands.ts`,
>   `inspectState.ts` and `ConsoleSummary.tsx` in `src/pool/`.

### 2.1 The problem

SPAWN has two ways to execute code and they differ in the way that matters
most to a beginner. Run starts a new Python that knows nothing. The
Interactive Console keeps every variable from every cell run since it started.
A result on screen can come from either, and after an edit it can come from
code that no longer exists.

Today the Output tab says `Running train.py` for a Run and
`run cell · train.py:12–20` for a cell (`src/spawn/controller.ts`,
`src/pool/commands.ts`). Neither says what that implies. Restarting the
console prints "console restarted: all variables are gone" after the fact.
`spawnAbove` ("Run All Cells Above") joins the cells into one piece of code
and runs it in whatever state the console has.

The review's pilot test asks students to "explain why a name available in a
cell fails on a fresh run". The interface should make that explainable.

### 2.2 Labels

Every block of results starts with a line that says where it came from, in
the same three-part form:

| Source                   | Label                                                                  |
| ------------------------ | ---------------------------------------------------------------------- |
| Run (F5)                 | `Run · fresh Python · train.py`                                        |
| Debug File               | `Debug · fresh Python · train.py`                                      |
| Check                    | `Check · fresh Python · train.py` (in the Check tab)                   |
| A cell                   | `Cell · lines 12 to 20 · the console remembers variables`              |
| A selection or one line  | `Selection · line 14 · the console remembers variables`                |
| The file in the console  | `File in the console · train.py · the console remembers variables`     |
| First cell after a start | The same, followed once by `Console started. It has no variables yet.` |

The words "fresh Python" and "the console remembers variables" each carry a
tooltip of one sentence: "A new Python process. Nothing from earlier runs or
from the console exists in it." and "Variables from every cell you have run
since the console started are still there, including ones whose code you have
since changed or deleted."

The results header (the file name with the command in its tooltip) gains the
same word: Run, Debug or Console.

### 2.3 Stale results

A console result is **stale** when the code that produced it has been edited
since. The mechanism already exists in a smaller form: inline values remember
each line's text when it ran and hide when the line differs
(`src/editor/inlineValues/store.ts`).

For each console exec the frontend records the file, the line range mapped
through later edits, and the text that ran. When the current text of that
range differs:

- the block's label in the Output tab gains `· edited since this ran`, and
  the block is drawn in the muted text colour;
- the cell's `# %%` line shows the same state beside its run button (see the
  state machine);
- rich blocks (tables, array cards, dataset checks) keep working, because
  they describe live console objects, but carry the same note.

Output from Run is never marked stale by an edit. It is a record of a finished
process, and clearing the output on each run (the default) already keeps one
run on screen. Phase 1 covers the related case of Run executing an older saved
version.

A second kind of staleness is ordering: a cell that ran _before_ a cell above
it was last run. Its result may depend on values the earlier cell has since
replaced. This is detectable from run sequence numbers and is shown as a
quieter note on the marker line: "ran before the cell above was last run". It
is an observation about order, not a claim that the result is wrong.

### 2.4 State machine

Per cell (a `# %%` section, or the lines above the first marker):

| State        | Marker line shows                   | Enters when                                    |
| ------------ | ----------------------------------- | ---------------------------------------------- |
| not run      | `▶ run`                             | file opened; console started or restarted      |
| running      | `running…`                          | the cell is sent to the console                |
| ran          | `▶ run · ran 14:02`                 | `done` with `ok: true`                         |
| failed       | `▶ run · error 14:02`               | `done` with `ok: false`                        |
| edited       | `▶ run · edited since it ran`       | the cell's text differs from the text that ran |
| out of order | `▶ run · ran before the cell above` | a cell above has a later run number            |

Console as a whole, shown in the status bar item that already reads Console
off / starting / ready / busy / error (`src/pool/status.ts`):

| State              | Meaning                                    | Leaves on                             |
| ------------------ | ------------------------------------------ | ------------------------------------- |
| off                | no process                                 | first cell run                        |
| starting           | process launching                          | `ready`, or failure                   |
| ready, empty       | running, no variables from the student yet | a cell runs                           |
| ready, N variables | holds state                                | a cell runs; Restart; Clear variables |
| busy               | a cell is running                          | `done`                                |
| stopped            | the process died or was closed             | Restart                               |

"ready, 7 variables" replaces the bare "ready". The count is the length of the
list the Variables pane already fetches after each exec.

`src/pool/cellState.ts` (new) holds both machines as pure functions with
tests. `src/editor/cellDecorations.ts` reads cell state for the marker widget;
`src/pool/hooks.ts` `onExecFinished` already delivers what it needs.

### 2.5 Commands

All in ☰ › Console and the command palette. The first two also appear in a
small menu on the cell's run button.

| Command                               | What it does                                                                                                                                                                                                         | What is lost, and how it is said                                                                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Restart and run all**               | Restarts the console, then runs the file's cells from the top, one exec per cell, stopping at the first cell that fails.                                                                                             | Asks first when the console holds variables: "Restart the console? These 7 variables will be cleared: df, model, X, y and 3 more. Files on disk are not changed."      |
| **Restart and run through this cell** | The same, stopping after the cell the cursor is in.                                                                                                                                                                  | Same question.                                                                                                                                                         |
| **Restart Interactive Console**       | Exists today. Gains the same question.                                                                                                                                                                               | Same question. The Output line afterwards reads "Console restarted. It has no variables."                                                                              |
| **Clear variables**                   | Removes the student's names from the console without restarting Python.                                                                                                                                              | "Clear 7 variables? Imported libraries stay loaded, and settings changed inside them (random seeds, plot styles) are not reset. Restart for a completely fresh start." |
| **Inspect state**                     | Opens the Variables tab with a summary above the list: Python version and path, when the console started, how many cells have run, from which files, the working folder, and which cells are edited or out of order. | Nothing.                                                                                                                                                               |

Notes:

- The question is asked only when there is something to lose. An empty console
  restarts without one.
- Running cells one exec at a time (instead of joining them, as `spawnAbove`
  does today) is what lets each cell's output carry its own label and state,
  and lets the run stop at the first failure with the later cells still marked
  "not run".
- **Clear variables is honest about being partial.** Deleting names does not
  undo what imports and library calls changed. That is why Restart is the
  primary action and Clear variables explains the difference. See question 9
  in section 8; dropping it is a defensible choice.
- F5 stays the predictable fresh run. None of this changes Run.

In the helper, `pool.py` gains two ops: `clear_variables` (delete every name
that does not start with `__`, reset `_`, drop the table and matrix
references `Displays` holds so their DataFrames can be freed, which also
addresses `POLISH_AUDIT.md` entry 88) and `state` (start time, exec count).

Files: `src-tauri/src/pool/pool.py`, `src/pool/protocol.ts`, `src/pool/live.ts`,
`src/pool/commands.ts`, new `src/pool/cellState.ts`, `src/pool/status.ts`,
`src/pool/VariablesPane.tsx`, `src/editor/cellDecorations.ts`,
`src/spawn/output.ts` and `src/output/OutputConsole.tsx` (block labels and the
stale style), `src/spawn/controller.ts` (the Run label), `src/app/appMenus.ts`,
`docs/GUIDE.md`.

Size: about one week. No new dependencies.

---

## 3. Examples: "Python basics" and "My first model"

> **Status, 2026-12-15: built on branch `phase-2` (commit `bd1afeb`). Not yet
> seen in the running app, and not yet tried on students.** The text below is
> the proposal as written and has not been edited.
>
> **Built:** the two choices on the start page (3.1); `fruit.csv` and
> `make_fruit.py` (3.2); the five exercises and the README (3.3, 3.4); the
> three fixes to the tour examples and the folder name `feature tour` (3.5);
> and the test the last paragraph asks for, `examples/run_examples.py`.
>
> **Not built, or not available:**
>
> - "Compare with previous run" belongs to section 5 and does not exist. The
>   comment in `4_learning_rate.py` therefore reads "In the Metrics tab,
>   press Compare and tick the two runs." Exercise 5 says the same.
> - `run_examples.py` is run by hand. It is not part of `npm run check` or
>   CI (see question 10).
>
> **Differed from the proposal:**
>
> - The start page now has "New file" and "Open a project", then a heading
>   "Try an example" with two buttons, "Python basics" and "My first model".
>   There is no longer a single "Try an example" button.
> - In exercise 2, `pd.to_numeric` changes nothing: pandas already reads
>   `n/a` as missing when it loads the file. The exercise says so and keeps
>   the line as the one that makes sure.
> - `fruit.csv` has 121 rows: 120 fruits and the one duplicated row.
> - An existing `more (data and machine learning)` folder is renamed to
>   `feature tour` with its contents, where the proposal only named the new
>   folder. Recent-file entries that point into the old name stop working,
>   and older copies of the three fixed tour files are left as they are.
>   This is a decision for the owner in the checklist.
>
> **Measured by `run_examples.py`** on Python 3.9 (no packages) and 3.12
> (with pandas): exercise 1 counts 5 empty cells in `weight_g`, 3 in
> `width_mm` and 1 in `kind`; exercise 2 reports 6 missing in `weight_g`;
> exercise 3 gets 104 of 113 fruits right; exercise 4 ends at loss 0.1674
> and accuracy 0.953 with `LR = 0.15`, and loss 0.4119 and accuracy 0.953
> with `LR = 0.015`; exercise 5 ends at `val_acc` 0.940 and 0.950.
> `torch_train.py` was never executed, because neither Python had torch.
> pandas 2.x was not tried.

### 3.1 What changes

**Try an example** on the start page offers two starting points instead of
opening `01_hello.py` directly:

- **Python basics**: the nine files in `examples/beginner/`, unchanged.
- **My first model**: a new set, described below.

Both are copied to `Documents/SPAWN Examples` as today, never overwriting a
file the student changed. The tour files stay available as a third folder for
people exploring SPAWN's features, renamed from
`more (data and machine learning)` to something that says what it is, for
example `feature tour`.

Rules for every example file:

- An ordinary script. It runs with `python file.py` in a terminal and can be
  taken to class.
- Prompts are comments in the file. No overlay, no wizard, no step counter, no
  progress tracking, no checking of answers.
- A prompt asks for a **prediction before running**, and leaves a comment line
  for the student to write it on.
- Explanations come after the student has looked, lower in the file or in the
  next file, not beside the question.
- Imports are plain. No `try: import pandas except ImportError`. If pandas is
  missing, the real `ModuleNotFoundError` appears and SPAWN's error card
  offers to set up the project and install it. That is the lesson.

### 3.2 The dataset

One small, messy, local CSV used by three exercises:
`examples/first_model/fruit.csv`, about 120 rows, generated by SPAWN's own
script with a fixed seed so there is no third-party licence to carry.

| Column     | Type                | Planted problems                    |
| ---------- | ------------------- | ----------------------------------- |
| `id`       | text, like `F017`   | not sorted; one duplicated row      |
| `weight_g` | number              | 5 empty cells; one written as `n/a` |
| `width_mm` | number              | 3 empty cells                       |
| `colour`   | number from 0 to 1  | none                                |
| `kind`     | `apple` or `orange` | 2 rows written `Apple`; 1 empty     |

Two classes that overlap a little, so a simple classifier gets most rows right
and a few wrong, and the wrong ones are worth looking at. The generator lives
in the repository (`examples/first_model/make_fruit.py`, not copied with the
examples) so the file can be regenerated and the planted problems are
documented in one place.

The subject is deliberately dull. See question 6 in section 8.

### 3.3 The files

| File                     | Needs                      | What the student does                                                                                                                                                                                                                                                                                | What it teaches                                                                                                                                                                    |
| ------------------------ | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1_count_empty_cells.py` | nothing (the `csv` module) | Reads `fruit.csv` with `csv.DictReader` and counts empty cells per column with a loop and a dict. Prompt: "Before you run this: open fruit.csv in a tab and guess which column has the most empty cells."                                                                                            | A CSV is text. Missing data is something you can count with the Python you already know. Reading a file from the script's own folder.                                              |
| `2_inspect_and_fix.py`   | pandas                     | Three `# %%` cells. Load and look at the table and the dataset check. Fix one problem (the `n/a`, then the empty weights). Run the check again. Prompt: "The check says 6 missing in weight_g. Your loop in exercise 1 said 5. Why?"                                                                 | The Interactive Console and what it remembers. `isna().sum()`, `pd.to_numeric`, `fillna` or `dropna` as choices with consequences. Rechecking after a fix (Phase 1's Check again). |
| `3_train_and_inspect.py` | pandas                     | Cleans the data in a few lines, trains a small classifier written in plain Python (the logistic regression from `train.py`, on two columns), prints accuracy, then lists the rows it got wrong with their real `id`. Prompt: "Pick one wrong row. Look at its numbers. Would you have got it right?" | A model is a function with numbers that were adjusted. Accuracy is a count of rows. Wrong predictions are specific rows you can look up in the original file.                      |
| `4_learning_rate.py`     | nothing                    | A copy of `examples/tour/train.py` with prompts. See 3.4.                                                                                                                                                                                                                                            | Loss and accuracy measure different things.                                                                                                                                        |
| `5_held_out.py`          | nothing                    | The same model with the points split into a training part and a held-out part, printing `loss`, `val_loss`, `acc` and `val_acc`. Prompt: "In exercise 4 the two learning rates gave the same accuracy. Do you expect the same on points the model has not seen? Write your guess, then run both."    | Why data is held out. Reading two curves on one chart. That the comparison from exercise 4 may or may not persist, and that the student can find out.                              |
| `README.md`              |                            | Half a page: the order, what each file needs, and that every file is theirs to change and break.                                                                                                                                                                                                     |                                                                                                                                                                                    |

Exercise 3 uses a hand-written classifier so the set needs only pandas. Using
scikit-learn there instead is closer to what courses teach and is question 5
in section 8.

### 3.4 The learning-rate exercise

`examples/tour/train.py` separates two groups of points with logistic
regression in pure Python, with `LR = 0.15`, `EPOCHS = 60` and seed 7. The
review ran it at two learning rates. I re-ran both with the `time.sleep`
removed and got the same last lines:

| `LR`  | Last printed training loss | Last printed training accuracy |
| ----- | -------------------------: | -----------------------------: |
| 0.15  |                     0.1674 |                          0.953 |
| 0.015 |                     0.4119 |                          0.953 |

Same rounded accuracy, very different loss. Accuracy counts decisions at a
threshold of 0.5. Loss also depends on how confident each prediction was.

The file as the student meets it (comments only; the code is `train.py`'s):

```python
# This program learns to separate two groups of points.
# Run it once (F5) and watch the loss curve in the Metrics tab.

LR = 0.15
# Try this next. Change LR to 0.015, but before you run it, write your
# prediction on the line below. After 60 rounds, will the loss be higher,
# lower or about the same? Will the accuracy?
#
# My prediction:
#
# Then run it, and use "Compare with previous run" in the Metrics tab.
```

Further down, after the training loop:

```python
# After you have compared the two runs:
# Did both models get the same number of points right?
# Were they equally sure about their answers?
# Accuracy counts how many answers were on the right side of 0.5.
# Loss also looks at how far each answer was from the truth.
# Two models can agree on every answer and still differ in loss.
```

What SPAWN does around it uses features that exist or are in this proposal:
Metrics draws both curves; "Compare with previous run" (section 5) puts the
one changed line beside the two results and labels them as training results;
Check then says what ran from disk. No part of the exercise is special-cased
in the app.

### 3.5 Fixes to existing examples

- **`examples/tour/overfit.py` is a simulation.** Its `loss` and `val_loss`
  come from formulas (`1.2 * math.exp(-epoch / 9) + …`); no model is trained.
  The docstring and the first printed line should say so: "This is a
  simulation: the numbers come from formulas, not from a model. It shows what
  an overfitting run looks like in the Metrics tab." The `accuracy 0.923` it
  prints is a constant and should be labelled the same way or removed.
- **`examples/tour/dataframe.py` and `torch_train.py` swallow `ImportError`.**
  Both catch it, print a terminal command (`uv add pandas`, `uv add torch`)
  and call `sys.exit(0)`, so the run "finishes" successfully having done
  nothing, and the student is sent to a terminal SPAWN exists to avoid. Remove
  the `try`/`except`. The plain import then fails with the real error, and the
  error card's Install button handles it.
- `examples/tour/README.md` and the "Try it" tables in `docs/GUIDE.md` follow.

Files: new `examples/first_model/` (five scripts, `fruit.csv`, `README.md`,
`make_fruit.py`), `examples/tour/overfit.py`, `dataframe.py`, `torch_train.py`,
`examples/tour/README.md`, `src/app/examples.ts` (a third glob, the folder
names, which file opens first for each choice, copying a `.csv`),
`src/app/Welcome.tsx` (the two choices), `docs/GUIDE.md`, `README.md`.

A test should run every example on the oldest and newest supported Python and
assert the two learning-rate lines above, so the numbers in the comments
cannot drift from the code.

Size: about one week, most of it writing and trying the exercises on people.

---

## 4. Data explorer

### 4.1 What it is

A way to look at one DataFrame held by the Interactive Console without writing
plotting code, where **every view shows the Python expression that produces
it**. The student learns the call by seeing it next to its result, and can copy
it into their file. The explorer never changes the DataFrame and never writes
code into the student's file.

It opens from a table block ("Explore"), from a DataFrame row in the Variables
pane, or from a dataset check card. It needs the console, because it needs the
live object; under Run there is nothing to ask.

### 4.2 Views

| View                | Shows                                                                                                                                                     | Equivalent Python shown                                                                |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Overview            | Rows, columns, memory, and per column: type, missing count, distinct count.                                                                               | `df.shape`, `df.dtypes`, `df.isna().sum()`, `df.nunique()`                             |
| Column, numeric     | Histogram (up to 30 bins), minimum, maximum, mean, median, standard deviation, missing count.                                                             | `df["weight_g"].describe()`, `df["weight_g"].plot.hist(bins=30)`                       |
| Column, categorical | The 20 most common values with counts, the number of other values, missing count.                                                                         | `df["kind"].value_counts().head(20)`                                                   |
| Missing values      | Count and share per column as bars; a button that filters the rows to those with a missing value in the chosen column.                                    | `df.isna().sum()`, `df[df["weight_g"].isna()]`                                         |
| Filter              | One or more conditions built from a column, an operator (`==`, `!=`, `<`, `<=`, `>`, `>=`, is missing, is not missing, contains) and a value.             | `df[(df["weight_g"] > 150) & (df["kind"] == "apple")]`                                 |
| Summary statistics  | The `describe()` table for the current filter.                                                                                                            | `df.describe()`                                                                        |
| Correlations        | A heat map of pairwise correlation between up to 30 numeric columns the student picks. A note that correlation measures straight-line relationships only. | `df[["weight_g", "width_mm", "colour"]].corr()`                                        |
| Target              | The student picks the column they want to predict. Class balance, and each other column's distribution split by class.                                    | `df["kind"].value_counts(normalize=True)`, `df.groupby("kind")["weight_g"].describe()` |
| Rows                | The rows behind any bar, bin, cell or filter, in the existing table viewer, with their real index labels.                                                 | `df.loc[["F017", "F052"]]`, or the filter expression                                   |

**Target selection replaces a guess with a choice.** The dataset check today
infers the target from column names (`target`, `label`, `y`, …) or the last
column (`pool_health.py`). Once the student picks one in the explorer, the
check uses it and says "Target: kind (you chose)" instead of "likely target".
Phase 1 makes the inferred target and leakage read as hypotheses; this lets
the student settle them.

**Links back to original rows.** Every aggregate is a door to the rows that
make it up: click a histogram bin, a value-count bar, a missing-values bar or
a class in Target, and the Rows view filters to them. Rows always carry the
DataFrame's own index, which depends on the Phase 1 fix that returns the index
with every page.

**The expression is exact.** `src/explore/expressions.ts` builds it from the
same structured description the helper executes, with column names and values
quoted by one function, and is tested so that the shown expression, pasted
into the console, returns what the view shows.

### 4.3 What runs where

| In the console helper (the student's Python)                                                                                                                                                           | In the UI                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All computation on the data: counts, histograms, value counts, statistics, correlations, filters, row pages. Uses pandas and numpy, which are already imported if a DataFrame exists. No new packages. | All drawing: bars and histograms with `src/output/chart.ts`, the heat map with `src/output/rich/heatmap.ts`, rows with `TableBlock.tsx`. Building the expression text. View state. |

The helper side is a new file, `src-tauri/src/pool/pool_explore.py`, written
beside `pool.py` and loaded on first use, exactly like `pool_health.py`. New
ops in `pool.py`: `explore_overview`, `explore_column`, `explore_corr`,
`explore_target`, `explore_rows`.

**A filter is data, not code.** The frontend sends
`[{ column, op, value }, …]`. The helper builds the mask with pandas
operations. No string from the UI is ever evaluated, which keeps the rule in
`docs/ARCHITECTURE.md` that looking at a value cannot run code.

Requests are served on the helper's main thread between cells, like every
other query. While a cell is running the explorer shows "The console is busy"
and waits.

### 4.4 Bounds

| What             | Bound                                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rows examined    | The first 50,000, the limit the dataset check already uses, and the view says "first 50,000 of 2,400,000 rows". Exact counts (missing, length) use all rows when that is O(rows) and cheap. |
| Columns listed   | 200 in Overview, with a filter box. The rest are counted.                                                                                                                                   |
| Correlation      | 30 columns at most, chosen by the student. Never the whole frame by default.                                                                                                                |
| Histogram        | 30 bins by default, 100 at most.                                                                                                                                                            |
| Value counts     | Top 20, plus an "other" count.                                                                                                                                                              |
| Row pages        | 200 rows per request (`MAX_TABLE_ROWS`).                                                                                                                                                    |
| Time per request | 200 ms target, as for dataset checks. A request that runs out returns what it has with `partial: true`, and the view says which numbers are from a sample.                                  |
| Text cells       | Cut at 200 characters in explorer responses. (`jsonable` in `pool.py` cuts other values' reprs at 200 today but passes strings through whole.)                                              |
| Memory           | The helper holds no copy of the frame. A filtered view is recomputed per request; only the filter description is kept.                                                                      |

### 4.5 Placement, scope and size

A fourth results tab, **Data**, shown only while an explorer is open. The
results can already be enlarged (Ctrl+Shift+J) and moved beside or below the
code. pandas first; polars after, since `Displays` already handles both.

Files: new `src-tauri/src/pool/pool_explore.py`, `pool.py`, `pool_test.py`,
`src/pool/protocol.ts`, `src/pool/live.ts`, new `src/explore/` (pure
`expressions.ts`, `model.ts`, the views), `src/output/OutputPanel.tsx`,
`src/output/rich/TableBlock.tsx`, `src/output/rich/DatasetBlock.tsx`,
`src/pool/VariablesPane.tsx`, `src-tauri/src/pool/pool_health.py` and
`src/dataset/tracker.ts` (use the chosen target), `docs/GUIDE.md`.

Size: three to four weeks. It can be delivered view by view: Overview, Column
and Rows first; Filter and Missing; then Correlations and Target.

---

## 5. Experiment comparison

### 5.1 What exists

Read from `src/spawn/runHistory.ts`, `runStore.ts`, `compare.ts`,
`src/output/CompareView.tsx` and `RunPanel.tsx`: each finished Run (since
Phase 1, whether or not it printed metrics) is recorded with its curves, final values, best
validation values and a snapshot (file path, code, interpreter, working
folder, arguments). The Metrics tab has a runs strip; Compare lets the student
tick two runs and shows sentences such as "Learning rate went 0.01 → 0.1.
final val_acc dropped from 0.91 to 0.84 (7 percentage points)", a metric
table and a code diff.

As built in Phase 1: the snapshot is the saved file Python ran; the last
"Runs to keep" runs (5 by default, up to 20) are saved per project for 8
projects, with or without metrics; Clear history exists; Compare names a
change of Python or folder. This section builds on that.

### 5.2 Proposed additions

| Addition                         | Detail                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Compare with previous run**    | After a run finishes, if an earlier run of the same file exists, one button in the runs strip opens the comparison of the two. No ticking. This is the step the learning-rate exercise depends on.                                                                                                                                                                                                           |
| **Pin a baseline**               | One pinned run per file per project, marked in the strip. "Compare with baseline" sits beside "Compare with previous run". A pinned run is exempt from the retention limit and from Clear history unless the student unpins it.                                                                                                                                                                              |
| **Names and notes**              | A run can be given a name (shown in the strip and legends in place of `#3 · 14:02 · 3.1s`) and a free-text note. Both are the student's own words, stored with the run, never generated.                                                                                                                                                                                                                     |
| **Code diff beside the metrics** | In a wide results panel the metric table and the code diff sit side by side, so the changed line and the changed number are read together. Stacked when narrow, as now.                                                                                                                                                                                                                                      |
| **Environment differences**      | Phase 1 already names a change of Python or working folder. Proposed: a third block that also lists arguments, versions of the packages the env probe already reads (numpy, pandas, torch, jax; `src-tauri/src/env/ml.rs`), and the size and modified time of data files the script opens by name (found by Check's path scan, `src/check/pathScan.ts`). "Nothing else differed that SPAWN can see" when so. |
| **Runs without metrics**         | Done in Phase 1: a run that printed no metrics is kept with its code and outcome. What remains is letting such a run be pinned as a baseline.                                                                                                                                                                                                                                                                |
| **Limits, stated**               | A fixed line under every comparison: "SPAWN compared the main file, the Python used and the packages listed. It cannot see changes in files you import, in data it did not list, or in random numbers without a fixed seed."                                                                                                                                                                                 |

### 5.3 Wording

The comparison reports what differed and what was measured. It does not say
one caused the other.

| Situation                         | Says                                                                                                                                                                        | Does not say                                       |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| One setting changed               | "One line changed: `LR = 0.15` became `LR = 0.015`. Last training loss: 0.1674 → 0.4119 (higher). Last training accuracy: 0.953 → 0.953 (the same to three decimals)."      | "Lowering the learning rate made the loss worse."  |
| Several things changed            | "Three things differ: `LR`, `EPOCHS` and the Python version. With more than one difference, this comparison cannot show which one changed the result."                      | Anything that picks one.                           |
| Nothing changed, results differ   | "The code and settings are the same, and the results differ. Possible reasons: random numbers without a fixed seed, a data file that changed, a different package version." | "The run is not reproducible because of the seed." |
| Nothing changed, results the same | "Same code, same result."                                                                                                                                                   |                                                    |
| A metric that is a percentage     | "Accuracy: 92.5% → 90.5% (2 percentage points lower)."                                                                                                                      | "dropped 2%"                                       |
| Training metrics only             | Every metric is labelled training or validation. With no validation series: "These are results on the training data. They do not show how the model does on new data."      | "better model"                                     |

`compare.ts` today calls scores and losses "better" or "worse". For a metric
whose direction is known that is an observation about the number, and it can
stay for the number ("lower loss") while the sentence avoids judging the run
or the model.

Files: `src/spawn/runHistory.ts` (`name`, `note`, `pinned`, package versions
and data files in `RunSnapshot`; keep runs without series), `runStore.ts`
(pinned runs outside the cap), `compare.ts` and `compare.test.ts` (the
sentences above, environment block), `src/spawn/controller.ts`
(`takeSnapshot`), `src/output/CompareView.tsx`, `RunPanel.tsx`,
`runPicker.ts`, `docs/GUIDE.md`.

Size: about two weeks.

---

## 6. Future model visualisation (plan only)

Nothing here is proposed for building in Phase 2. It is recorded so the
earlier sections leave room for it.

Common rules for all of it:

- **Optional and explicit.** Every item runs only when the student asks for
  it, on a model and an input they name. Nothing is traced during ordinary
  runs.
- **In the console helper, never importing a framework.** The helper looks for
  `torch` in `sys.modules`, the way `torch_device` and `torch_module_info` do
  now. If the student has not imported it, the feature is not offered.
- **No new packages.** No `torchinfo`, no `torchviz`.
- **Clean up.** Any hook registered on the student's model is removed in a
  `finally`, including when the forward pass raises.
- **Bounded.** A fixed cap on layers listed, values sampled and time spent.

| Item                     | Plan                                                                                                                                                                                                                                                                                             | Framework                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Model structure          | A tree from `named_modules()`: name, class, parameter count per node and in total. `torch_module_info` already counts parameters.                                                                                                                                                                | PyTorch. A Keras equivalent is possible later from `model.layers`.         |
| Parameter counts         | Per layer, trainable against frozen, with bytes. Part of the tree.                                                                                                                                                                                                                               | PyTorch.                                                                   |
| Tensor shape tracing     | "Trace shapes" for one call the student writes, such as `model(x)`. Forward hooks on leaf modules record input and output shape. Shown as a table in call order. If the pass raises, the table ends at the layer that failed, with the shapes it received, which is the case students need most. | PyTorch hooks. Framework-specific by nature.                               |
| Layer inputs and outputs | From the same trace: per layer, the output's shape, dtype, device and four numbers (minimum, maximum, mean, share of zeros), computed on at most 1,000,000 sampled values (`STATS_SAMPLE`). No tensors are kept.                                                                                 | PyTorch.                                                                   |
| Device and dtype changes | In the trace table, a row is marked where the device or dtype differs from the row before. This points at the usual "expected all tensors to be on the same device" error before it happens.                                                                                                     | PyTorch.                                                                   |
| Gradients                | After the student has called `loss.backward()`: per parameter, gradient norm, and whether the gradient is `None` or all zeros, worded as an observation ("this parameter received no gradient"). Histograms on request.                                                                          | PyTorch.                                                                   |
| Misclassifications       | Given true and predicted labels, list the rows or images the model got wrong, and link each to its source row. The confusion matrix already lists sample indices per cell (`matrix_cells`); this adds the row or the thumbnail.                                                                  | Framework-neutral: it works on arrays of labels from any library, or none. |

Order, if and when it is built: misclassifications first (neutral, and it
extends something that exists), then structure and parameter counts, then
shape tracing, then gradients.

The debugger covers part of this at no extra cost. Paused inside `forward`,
the locals list already shows each tensor's shape, dtype and device through
the shared summariser. That may turn out to be the shape tracer most students
need, and it should be observed in use before a separate one is built.

---

## 7. Explicitly deferred

From the owner's brief. None of these is planned or designed here.

| Deferred                              | Why                                                                                                                                                                                                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git integration                       | It serves students who already use Git and adds a large surface (staging, conflicts, credentials) to a tool for people writing their first programs. Courses that teach Git teach the command line.                                                  |
| A separate Tests panel                | Check already runs the tests and reports them. A jump to the first failed assertion belongs inside Check. A second place for test results would split one answer in two.                                                                             |
| A full package manager                | The error card installs the missing package into the project's own environment, which is the case a student meets. A package browser invites installing things nobody asked for. A read-only package list in the Python picker can come when needed. |
| More built-in themes                  | 22 ship. Themes are data files a student can add. More built-ins add maintenance and contrast testing, not capability.                                                                                                                               |
| An extension marketplace              | It needs a stable plugin API, a security model and moderation. It is also a route by which AI features would enter the IDE against the first principle.                                                                                              |
| Remote execution, SSH, remote kernels | They contradict "local" and add accounts, keys and network failure modes.                                                                                                                                                                            |
| Proprietary notebook formats          | SPAWN's cells are comments in a plain `.py` file that runs anywhere.                                                                                                                                                                                 |
| Cloud sync                            | No accounts, no telemetry, nothing sent anywhere.                                                                                                                                                                                                    |
| Major rewrites                        | The architecture works: a thin Rust host, pure TypeScript logic with tests, stdlib-only helpers. Everything in this proposal fits it.                                                                                                                |

Also deferred within this proposal, with reasons given where they arise:
conditional breakpoints, watch expressions, editing variables while paused,
stepping backwards, multi-thread and multi-process debugging, attaching to a
running process, debugging a console cell, a `sys.monitoring` engine, polars in
the first data explorer, and all of section 6.

`docs/ROADMAP.md` still lists a Tests panel (C), an Environment and packages
panel (D) and minimal Git (F) as the next work, ahead of the debugger. The
brief defers all three. The roadmap needs to say so, whichever way the owner
decides.

---

## 8. Open questions for the owner

Each has my recommendation. The first three block the debugger.

**Decided by the owner on 2026-12-15:** questions 1, 2 and 3 are accepted as
recommended. The key for Debug File (part of question 2) is still open, and
so are questions 4 to 10. Accepting these answers is not yet a go-ahead to
build.

1. **Which debugger engine?** (Accepted.) Recommendation: `bdb` from the standard library
   on its settrace back end, for every supported Python, with the engine
   behind an interface and a spike (stage 0) to measure real coursework before
   stage 1 is committed. This replaces the "debugpy over DAP" plan in
   `docs/ARCHITECTURE.md`. Accepts that debugged runs of long pure-Python
   loops are several times slower than Run.

2. **Should F5 stop at breakpoints?** (Accepted; the Debug File key is
   still open.) A beginner who sets a red dot and presses
   Run will expect it to stop. Recommendation: no. F5 stays the fresh,
   untraced Run with no overhead, and when the file has breakpoints the
   Output tab says once, "Run ignores breakpoints. Use Debug File to stop at
   them." A Debug button appears beside Run only while the active file has a
   breakpoint, so the default top bar is unchanged. The key for Debug File
   (Ctrl+F5 is my suggestion) needs your decision, since VS Code uses that
   chord for the opposite.

3. **Where do debug variables go?** (Accepted.) Recommendation: the existing Variables tab
   in the sidebar, with controls in the top bar, so the Output tab stays
   visible while stepping. The alternative is a Debug tab in the results. This
   should be looked at next to the pinned handout once Phase 1 has landed.

4. **May the debugger call a student's `__repr__`?** Recommendation: not by
   default. Show the class name and fields; offer "Show repr" per value. This
   is safer and never hangs, at the cost of not showing a custom repr the
   student may have just written and want to see.

5. **Should "My first model" use scikit-learn?** Recommendation: no for the
   first set. Exercise 3 trains a classifier written in plain Python so the
   whole set needs only pandas, and the model has no hidden parts. A follow-up
   exercise can do the same task with scikit-learn. If your course audience
   meets scikit-learn in week one, the other answer is reasonable.

6. **Example names and data.** The brief says "Learn Python" and "Train Your
   First Model"; the review says "Python basics" and "My first model". This
   proposal uses the review's. And is a synthetic `fruit.csv` generated by
   SPAWN's own script acceptable, or do you want a real dataset (which needs a
   licence check) or a subject closer to SPAWN's identity? Recommendation:
   the review's names and the synthetic file.

7. **Minimum Python stays 3.9?** Recommendation: yes, because Apple's system
   Python is 3.9 and it is what a Mac has before any setup. The cost is that
   the fastest debugger design (`sys.monitoring` alone) is not available. If
   you would raise the minimum to 3.12, question 1's answer changes.

8. **Order of Phase 2 work.** Recommendation: execution state (section 2) and
   the examples (section 3) first, about two weeks together, because they are
   small and the review's pilot needs both; then the debugger stages 0 to 3;
   then experiment comparison; then the data explorer. If the pilot runs
   first, let its result reorder this, as the review suggests.

9. **Keep "Clear variables"?** It cannot fully reset Python: imports and
   library settings survive. Recommendation: keep it in the Console menu with
   wording that says exactly that, and make Restart the action on buttons. If
   you would prefer one unambiguous action, drop Clear variables and keep only
   Restart.

10. **Should CI run the Python helpers on 3.9 to 3.14?** Recommendation: yes,
    one new matrix job that runs `pool_test.py` and the new `debug_test.py`.
    It adds CI minutes on every pull request and is the only way to keep the
    version promise honest.
