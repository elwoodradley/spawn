# SPAWN roadmap

_Updated 2026-12-15 on branch `phase-2`. This page has two parts. The list
below is the current plan. Everything under [History](#history) is the older
implementation plan, kept as a record._

Direction, unchanged: a small, fast, student-focused Python IDE. "Write Python
and see what it does." No AI features in this codebase. See
[PRODUCT_VISION.md](PRODUCT_VISION.md).

## Now / Next / Later

### Now: what ships on this branch

This is current behaviour. [GUIDE.md](GUIDE.md) describes all of it.

- Run a file in a fresh Python with output, `input()` and `plt.show()` charts
  in the results. Stop, clickable tracebacks, error cards.
- The Interactive Console: `# %%` cells, selections, tables, array cards,
  figures, Variables, values beside the code, dataset checks.
- A label on every block of results that says where it came from, a state on
  every cell, and commands that restart the console and run the cells again
  (new in Phase 2, on branch `phase-2`; see below).
- Two example sets on the start page, "Python basics" and "My first model"
  (the second is new in Phase 2, on branch `phase-2`; see below).
- The Metrics tab: live curves, training notes, kept runs, Compare.
- Check Before Submitting (F6).
- Code help through pyright (optional).
- Python interpreter discovery, per-project selection, one-click `.venv`.
- Word handouts as read-only tabs, and **Pin Handout** (new in Phase 1).
- Line length in the status bar and selecting lines and blocks from the line
  numbers (new in Phase 1).
- 22 themes plus Omarchy, Save as, and the start page.

There is no published download. A draft v0.1.0 release exists on GitHub and is
not published. SPAWN is built from source.

### Now: Phase 1 commitments and their status

Phase 1 is the owner's development brief of 2026-12-15. The code is on branch
`phase-1`. "Done" below means implemented and covered by automated tests.
**Nothing in this table has yet been seen working in the running app.** The
hands-on pass is pending, and [PHASE1_CHECKLIST.md](PHASE1_CHECKLIST.md) lists
the exact steps and the evidence for every line.

| Commitment                                                    | Status | What is missing                                                                                                                               |
| ------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Pin Handout                                                   | Done   | Hands-on verification. No keyboard shortcut is assigned.                                                                                      |
| Line length in the status bar, optional line length reference | Done   | Hands-on verification.                                                                                                                        |
| Select lines and Python blocks from the line numbers          | Done   | Hands-on verification.                                                                                                                        |
| 1. Check Before Submitting reports tests accurately           | Done   | Hands-on verification.                                                                                                                        |
| 2. Run history matches what Python ran                        | Done   | Hands-on verification. Pinning a baseline run is a Phase 2 proposal.                                                                          |
| 3. Inline values                                              | Done   | Hands-on verification. Per-line values need execution tracing, which is Phase 2.                                                              |
| 4. Training metrics                                           | Done   | Hands-on verification. Known limit: a step counter printed without a total restarts each epoch, so that curve zigzags.                        |
| 5. Data inspection                                            | Partly | Whole-table sorting for polars. A confusion matrix from a scikit-learn call that leaves no evidence stays a plain array until you ask.        |
| 6. Environments                                               | Partly | Only the notice for a file outside the project was built. Missing-Python setup and environment creation with and without uv were not checked. |
| 7. Performance and recovery                                   | Partly | Trash on Windows. The output flood, Stop, console interrupt and restart, and dialog focus were not measured or reviewed again.                |
| 8. Handout quality                                            | Partly | Pin Handout is built. The audit of mixed Word content across themes needs the running app and has not been done.                              |
| Documentation: vision, roadmap, checklist, guide              | Done   |                                                                                                                                               |
| Phase 2 proposal                                              | Done   | The owner answered questions 1 to 3 on 2026-12-15. Questions 4 to 10 are open.                                                                |

### Now: Phase 2 work built on branch `phase-2`

Two parts of [PHASE2_PROPOSAL.md](PHASE2_PROPOSAL.md) are built: section 2
(execution state) and section 3 (examples). The code is on branch `phase-2`,
which has not been merged. "Done" means implemented and covered by automated
tests. **Neither has been seen working in the running app.**
[PHASE2_CHECKLIST.md](PHASE2_CHECKLIST.md) lists the evidence and the steps
of the hands-on pass.

| Item                                                                                                     | Status | What is missing                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Result labels (`Run · fresh Python · train.py`), "edited since this ran", cell states                    | Partly | Hands-on verification. Not built: the word Run or Console in the results header, the label in the Check tab, and a tooltip on each phrase (the whole line has one tooltip).                                                                   |
| Console commands: Restart and Run All, Restart and Run Through This Cell, Clear Variables, Inspect State | Done   | Hands-on verification. Whether to keep Clear Variables is an open question for the owner.                                                                                                                                                     |
| Run All Cells Above runs cell by cell and stops at the first failure                                     | Done   | Hands-on verification.                                                                                                                                                                                                                        |
| "My first model": five exercises and `fruit.csv`, beside "Python basics" on the start page               | Done   | Hands-on verification. Exercise 4 tells the student to press Compare and tick two runs, because "Compare with previous run" is not built. Not tried with pandas 2.x. Not tried on students.                                                   |
| Tour examples fixed; tour folder renamed to `feature tour`                                               | Done   | Hands-on verification. `torch_train.py` has never been executed by the example tests, because no test Python had torch. Renaming an existing folder breaks recent-file entries that point into it; the owner has not said this is acceptable. |
| `examples/run_examples.py`                                                                               | Done   | It is run by hand. It is not part of `npm run check` or CI.                                                                                                                                                                                   |

### Next: proposed, not built

The rest of [PHASE2_PROPOSAL.md](PHASE2_PROPOSAL.md) is still a proposal.
None of the following is built:

- **A visual debugger**: the executing line, local variables and what changed,
  breakpoints, step into / over / out, pause and stop, inside the window. The
  proposal recommends building it on the standard library's `bdb`, not on
  debugpy and DAP as [ARCHITECTURE.md](ARCHITECTURE.md) and
  [RESEARCH.md](RESEARCH.md) once planned. The owner accepted that
  recommendation on 2026-12-15, along with the answers to questions 2 and 3.
  Accepting them is not yet a go-ahead to build, and the key for Debug File
  is still open.
- **Experiment comparison additions**: "Compare with previous run", a pinned
  baseline run, names and notes on runs, and a list of what differed in the
  environment. Compare itself exists from Phase 1.
- **A data explorer**.
- Later, **model visualization** (a plan only).
- From section 2, the three pieces listed as not built in the table above.

Also next: the hands-on pass on macOS, Linux (Omarchy) and Windows for both
phases, the items marked "Partly" in the two tables above, and the owner's
answers to open questions 4 to 10 of the proposal.

### Later: deferred on purpose

These are not planned. The reasons are in
[PRODUCT_VISION.md](PRODUCT_VISION.md).

- Git integration
- A separate Tests panel (tests are reported inside Check)
- A full package manager
- More built-in themes
- Extension marketplaces
- Remote execution and SSH
- Proprietary notebook formats
- Cloud sync
- Major rewrites

Smaller things that are known and not scheduled: Rename symbol across files,
PDF handouts, a plotly renderer, automatic discovery of conda environments,
scratch files.

## History

_The plan below was written 2026-09-26 against the Phase 2 codebase and is
kept as a record. "Phase" numbers in it belong to that older plan, not to the
Phase 1 and Phase 2 of the December 2026 brief above. Sections A, B and G
landed. C (Tests panel), D (Environment and packages panel) and F (Git) are
now deferred, see "Later" above. E (Scratch files) is not scheduled._

### Principles that decide design questions

1. Reveal, don't automate. Show the shape; never rewrite the model.
2. Real terminology everywhere a student can see it.
3. Keep normal Python visible: the command that ran, the real traceback.
4. Reduce tool friction, not intellectual friction.
5. Stay small and fast: justify every dependency by size, startup and memory.

### Architecture as it stands (what the plan builds on)

- **Rust host** (`src-tauri/src`): `proc/` spawns children and streams UTF-8
  chunks over a Tauri `Channel`; `pool/` adds an authenticated loopback socket
  for the Interactive Console; `env/` discovers interpreters and probes them.
  Rust never interprets application protocols.
- **Editor** (`src/editor`): one `EditorView`; each open file has its own
  `EditorState` built by `createDocumentState` from `baseExtensions` plus a
  per-file update listener. Theme and editor prefs live in Compartments.
- **Execution**: `src/spawn/controller.ts` (fresh process), `src/pool/live.ts`
  (console) both feed one `OutputModel`; rich values come through
  `src/pool/protocol.ts`.
- **Project state** (`src/app/state.ts`): project root, tabs, active file;
  `clutch.ts` persists the session; `recent.ts`, `settings.ts`.
- **Interpreter** (`src/env/store.ts`): candidates, per-project selection,
  ML probe, memory.
- **Docs viewer** (`src/viewer`): `.docx` → sanitized HTML.

#### Architectural issues for language intelligence

_Landed. Kept as the record of why it is built this way. Item 2 is still the
real limit: only the visible file is open on the server, which is why Rename
symbol changes the current file only and Go to definition cannot jump into
another file._

1. **Framing.** LSP over stdio is `Content-Length`-framed JSON-RPC counted in
   bytes. `proc/` decodes to text, so byte counts would be lost. Fix: a small
   Rust `lsp/` module that deframes on the byte stream and forwards whole
   messages over a `Channel`, the same shape as `pool/`. Frontend never
   parses framing.
2. **Open-file model.** `@codemirror/lsp-client`'s default workspace treats
   only files with a live `EditorView` as open, and we have one view with
   swapped states. Result: `didOpen`/`didClose` on every tab switch and
   diagnostics only for the visible file. Acceptable for a first release;
   a custom `Workspace` backed by `documents.ts` (all tabs stay open, edits
   synced from each state's update listener) is the follow-up.
3. **Server acquisition.** Pyright is a Node program. Students will not have
   Node. `uv tool` can install the PyPI `pyright` package, which downloads
   its own Node on first run; system `pyright-langserver` on PATH is used
   when present. Never silently: SPAWN asks once, shows where it installs,
   and works without it (editor just has no intelligence).
4. **Interpreter coupling.** Pyright must be told the selected interpreter
   (`python.pythonPath`, `venvPath`) or imports won't resolve. Selection is
   already per project; changing it restarts the server, exactly as it
   restarts the console.
5. **Per-file extensions.** `client.plugin(uri)` is a per-state extension, so
   it slots into `createDocumentState` alongside the update listener. No
   change to the single-view design is needed.
6. **Hover.** Two hover sources will exist: Pyright's docs and the console's
   live value card. They must be one tooltip: docs first, live value beneath
   when the console is idle and knows the name.

No rewrite is needed. Nothing above requires touching `proc/`, `pool/`, the
output model or the renderers.

### A. Terminology standardization (Phase 3, first)

_Landed._

User-facing text only; internal identifiers keep their names until a quiet
migration (command ids such as `brood.open` stay, so saved keybindings and
settings are untouched).

| Old term          | New term                                |
| ----------------- | --------------------------------------- |
| Brood             | Project                                 |
| Clutch            | Session                                 |
| Metamorphosis     | Python Interpreter / Select Interpreter |
| Croak             | Error / Traceback                       |
| Pool              | Interactive Console                     |
| Spawn (action)    | Run                                     |
| Run tab (metrics) | Metrics tab (to free "Run")             |

Where: menus (`appMenus.ts`), commands' titles (`appCommands.ts`,
`spawn/commands.ts`, `pool/commands.ts`, `tabCommands.ts`, `viewCommands.ts`),
welcome, dialogs, toasts, tree, sidebar tabs, status bar, settings panes,
output header and system lines, console status, variables pane, hover card,
example files and their prints, README, CONTRIBUTING, GUIDE, ARCHITECTURE
(prose; module names stay with a mapping note), THEMES (the `croak` colour
token becomes `error`, with `croak` accepted as an alias so existing theme
files keep working), the example folder name.
Tests: string assertions in `output.test.ts`, `metrics.test.ts` and friends
updated; a lint-style test that scans UI string literals for the old words.

### B. Pyright / LSP (Phase 3)

_Landed, with three differences from the plan below. There is no Problems
list in the output area; problems are underlines in the editor. There is no
"install pyright" command; SPAWN runs pyright through uv when the user turns
that on. Rename symbol exists (F2) and renames within the current file. In the
app this feature is called Code help._

**New modules**

- `src-tauri/src/lsp/mod.rs`: `lsp_start(program, args, cwd, on_message)`,
  `lsp_send(id, json)`, `lsp_stop(id)`; byte-accurate `Content-Length`
  deframer with tests; reuses `proc::launch`.
- `src/lsp/transport.ts`: the `Transport` object the client wants
  (send / subscribe / unsubscribe) over the IPC channel.
- `src/lsp/server.ts`: locate or install pyright (PATH → `uv tool` → offer to
  install), start per project, pass interpreter settings, restart on
  interpreter or project change, expose status for the status bar.
- `src/lsp/client.ts`: one `LSPClient` per project with `rootUri`,
  `initializationOptions`, `sanitizeHTML` (DOMPurify, already present),
  `timeout`; the per-file extension for `createDocumentState`.
- `src/lsp/diagnostics.ts`: the Essential / Standard / Strict policy.
  Essential = pyright `basic` mode plus a client-side allow-list (syntax
  errors, `reportUndefinedVariable`, `reportMissingImports`,
  `reportMissingModuleSource`, `reportCallIssue`, `reportArgumentType`,
  `reportAttributeAccessIssue`, `reportIndexIssue`, `reportOptionalSubscript`);
  Standard = pyright `standard` unfiltered; Strict = `strict`. Messages keep
  Pyright's text and rule code; a Problems list in the output area lists
  them with jump-to.
- `src/lsp/hover.ts`: merged hover (docs + live value).
- `src/lsp/commands.ts`: go to definition (F12), find references
  (Shift+F12), rename symbol later, restart language server, install pyright.

**Changed**: `createEditor.ts` (add the plugin per file), `documents.ts`
(URI per path), `settings.ts` (`lsp.diagnostics`, `lsp.enabled`),
`SettingsDialog` (Editor pane: diagnostics level), status bar item, GUIDE.

**Dependencies**: `@codemirror/lsp-client` (already installed, 6.3.0). No
new Rust crates. Pyright itself is not bundled.

**Platform**: Windows needs `pyright-langserver.cmd`/`.exe` resolution and
`CREATE_NO_WINDOW` (already in `proc`); file URIs must be built correctly
(`file:///C:/…`); macOS/Linux paths straightforward. uv tool dir differs per
OS; ask uv where it is (`uv tool dir`).

**Regression risks**: editor keystroke latency from completion requests
(debounce is the client's default; measure), duplicate hover tooltips,
diagnostics noise (why Essential is the default), server crash loops (cap
restarts, show status). Nothing in run/console paths changes.

**Tests**: Rust deframer (split frames, multi-message chunks, UTF-8 bodies);
diagnostics filter per level; URI building on both path styles; transport
request/response matching; an integration test that starts pyright on the
example project when `pyright-langserver` is available, skipped otherwise.

### C. Tests panel (Phase 3.5)

_Not built and now deferred. Test results are reported inside Check._

- Detection: `pytest` config or `tests/`/`test_*.py` → pytest; `unittest`
  imports → `python -m unittest`; otherwise, or when the project sets one, a
  custom command (`tester.py`) in a project file `.spawn/project.json`
  (`{"test": {"command": ["python", "tester.py"]}}`).
- Structured results: run pytest with `-p no:cacheprovider --junitxml` to a
  temp file or the `pytest-json` style `-r` output; parse JUnit XML (stdlib
  on the Python side is not needed, parse in TS). unittest via
  `-v` output parsing. Raw output always kept in the Output tab.
- UI: `src/tests/TestsPanel.tsx` as a third output tab; pass/fail list, the
  failure's expected/received when parsable, Jump to test / Jump to source
  (traceback frames), Rerun failed (`--lf` for pytest).
- Commands: Run Tests (Ctrl+Shift+T), Stop Tests, Rerun Failed, Jump to
  Failure. Reuses `proc` and the output model unchanged.

### D. Environment and packages panel (Phase 3.5)

_Not built and now deferred, as a full package manager. One part exists in
another form: the error card for a missing module installs the package into
the project's own environment._

- A sidebar tab "Environment" fed by the existing `env/store.ts` plus a new
  Rust `env_packages(python)` (runs `<python> -m pip list --format json`, or
  `uv pip list --python <python> --format json` when uv is present) and a
  package-manager detector (`uv.lock`/`pyproject.toml` → uv; `requirements.txt`
  → pip; `.venv` present or not).
- Install action: "Install pandas into .venv (uv add pandas)" with the exact
  command shown, run through `proc` with streamed output; never automatic.
  Later: a `ModuleNotFoundError` in a traceback offers the same button.
- Tests: manager detection from fixture trees; package list parsing.

### E. Scratch files (Phase 3.5)

_Not built and not scheduled. "Save as…" exists on its own (Ctrl+Shift+S)._

- "Send to Scratch" on the editor context menu and Edit menu: creates
  `~/.local/share/dev.stonetoad.spawn/scratch/scratch-<n>.py` (app data dir),
  opens it as a tab marked "scratch", runs with the project interpreter and
  the project as cwd, works in the console, has language intelligence.
- "Save as…" turns it into a normal file; "Discard" deletes it. Scratch
  files are excluded from recents unless saved.

### F. Minimal Git (Phase 3.5)

_Not built and now deferred._

- Rust: `git_status(root)`, `git_branch`, `git_diff(path)`, `git_stage`,
  `git_unstage`, `git_commit(message)`, `git_push`, `git_pull`, all by
  running the system `git` through `proc` (no libgit2 dependency: keeps the
  binary small and behaviour identical to the CLI students are taught).
- UI: tree badges (M / A / D / U), status bar `main · 2 modified`, a
  "Changes" sidebar tab with a two-column diff viewer (`@codemirror/merge`,
  already in the CodeMirror family), stage/unstage per file, a commit box,
  push/pull buttons that show git's real output.
- Not doing: rebase, cherry-pick, merge tooling, history graphs, hosting
  integrations.

### G. Notices (landed 2026-09-28)

All rule-based, no model: Check Before Submitting (F6, `src/check/`), error
cards with fix buttons (`src/errors/`), training problems above the charts
(`src/spawn/health.ts`), values beside code after a console run
(`src/editor/inlineValues/`), dataset checks (`pool_health.py`,
`src/dataset/`), run history with code snapshots and compare
(`src/spawn/runStore.ts`, `compare.ts`), hardware nudges (`src/nudges/`).
Left for later: a settrace / `sys.monitoring` "trace this run" mode for
per-line values inside functions (the current inline values are a snapshot
of module globals after a console run). That is now part of the Phase 2
proposal.

### Order of work

_Steps 3 and 4 are superseded by the Now / Next / Later list at the top of
this page._

1. Done: terminology (A), one sweep, then build, tests, GUIDE.
2. Done: LSP transport + pyright acquisition + diagnostics (B), then
   completion, hover, signatures, definition, references.
3. Superseded: Tests panel (C), Environment panel (D), Scratch (E), Git (F).
   None was built. C, D and F are deferred.
4. Superseded: Debugger (Phase 4), Data Explorer and PDF (Phase 5), shape
   tracing and model visualization (Phase 6). The debugger, the data explorer
   and model visualization are now in the Phase 2 proposal.

Each step ends with `npm run check`, a release build, and a hands-on run.

### Landed since this plan was written

- A layout built around write, run, see: one top bar (☰ menu, Files, tabs,
  Run/Stop, Check), and results that sit beside or below the code and can be
  moved or hidden.
- A start page with New file, Try an example and Open a project, and a list
  of recent files and projects. (Since changed on branch `phase-2`: New file
  and Open a project, then two example sets under "Try an example".)
- Nine beginner examples, copied to `Documents/SPAWN Examples`.
- An answer box for `input()` beside the question.
- The SPAWN character: a face that shows idle, running, finished and error.
- Fitting in on Omarchy: a theme that follows the system theme, and no title
  bar on tiling window managers.
- A content security policy and a navigation guard.
- A setting to turn off the parameter popup, and Escape to hide it.
- Close project, back to the start page.

The audit of that work left four things open. Three have since been built:
Save as (Ctrl+Shift+S), inline charts for `plt.show()` under Run, and a run
button for the lines above the first `# %%`. Rename symbol across files is
still open.
