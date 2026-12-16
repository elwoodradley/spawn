# Phase 1 checklist

_Written 2026-12-15 against branch `phase-1` at `438cc1f`. Phase 1 is the
owner's development brief of that date, with the independent product review
it refers to._

This page lists every confirmed issue from the review and the brief, the
three owner features and the eight "Other Phase 1 work" items. Each has a
status, what was done, and how it was verified.

## How to read "Verified by"

Five kinds of evidence are kept apart. A count of passing tests is not
hands-on evidence.

- **automated test**: a named test covers it and passes.
- **seen in the running app**: someone did it by hand in a built app, on a
  named operating system.
- **source inspection**: the code was read and should behave this way. No
  test and no hands-on check.
- **pending verification**: believed done; the hands-on check has not been
  made. The steps are listed.
- **unresolved**: known not to work, not built, or not known.

### The state of the evidence today

**A first hands-on pass was made on macOS on 2026-12-15**, in a release build
of this branch. It covered the items in the table below and nothing else.
Every other hands-on line in this file still reads "pending verification"
and lists its steps: for those, "Done" means "implemented and covered by
automated tests", and no more. Where a section below says "Not seen in the
running app" and the table here says otherwise, the table is newer.

| Seen in the running app (macOS, release build, 2026-12-15)                                                                                   | Result |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Pin Handout from the document header; the document leaves the tabs, the code tab returns, results move below the code                        | works  |
| Find "Grading" in the pinned handout, zoom to 120%, switch code tabs, Run a program that uses `input()`, run Check: the handout did not move | works  |
| Unpin: the document returns as a tab and the results go back beside the code                                                                 | works  |
| Status bar shows "Ln 1, Col 1 · 27 chars" and follows the cursor's line                                                                      | works  |
| Click a line number selects the line; double-click selects the enclosing `for` block                                                         | works  |
| Check panel line "Ran sudoku.py as saved on disk with Python 3.12.16 (...) in hw/." and the limits sentence                                  | works  |
| Notice for a file outside the project, and "Open its folder as the project"                                                                  | works  |
| `Epoch [1/8] Train Loss: ... \| Val Loss: ... \| Accuracy: 64.0%`: epoch 8/8, Train and Val Loss on one chart with the gap, Accuracy in %    | works  |
| A 500-row table with shuffled text labels shows its own labels; dataset card with "Check again", the time and cell, and "Target column"      | works  |
| Inline values after running cells                                                                                                            | works  |
| Editor empty state with "New file" and "Open a file"                                                                                         | works  |

Not reached in that pass: move to Trash through the app (the background
screen tools could not put the keyboard in the file list or open its menu;
the same file-system move was tried by hand on this Mac and worked), the
Theme menu and every other menu, Shift-click and drag on line numbers, the
keyboard shortcuts, resizing and collapsing the handout, light themes,
narrow windows, sorting and paging a table, "View as", Compare, Clear
history, the line length reference setting, and all of Linux and Windows.

Automated evidence:

| What                                                                  | Result                                     | Evidence                                                                               |
| --------------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------- |
| Frontend tests (`npx vitest run`)                                     | 1022 tests in 105 files, all passing       | automated test. Run on macOS, 2026-12-15, at `438cc1f`, while these docs were written. |
| Console tests (`pool_test.py`) with numpy, pandas, matplotlib         | 0 failures on Python 3.12                  | automated test. Run again by the lead on 2026-12-15.                                   |
| Console tests without packages                                        | 0 failures on Python 3.9                   | automated test. Run again by the lead on 2026-12-15.                                   |
| `npm run check` as a whole (eslint, tsc, clippy, rustfmt, cargo test) | passes: 1025 frontend tests, 45 Rust tests | automated test. Run on macOS, 2026-12-15, at the tip of `phase-1`.                     |
| Release build (`npm run tauri build -- --bundles app`)                | builds on macOS (5.7 MB app)               | seen. Not built on Linux or Windows for this branch.                                   |
| Rust tests for `trash.rs` (3 tests)                                   | passing                                    | automated test, part of `npm run check`. They cover naming, not the move itself.       |

The console tests are not part of `npm run check` or CI. See
[CONTRIBUTING.md](../CONTRIBUTING.md#the-console-tests).

## Status at a glance

| Item                                               | Status   |
| -------------------------------------------------- | -------- |
| Owner feature: Pin Handout                         | Done     |
| Owner feature: line length in the status bar       | Done     |
| Owner feature: select lines and Python blocks      | Done     |
| 1. Check Before Submitting                         | Done     |
| 2. Run history                                     | Done     |
| 3. Inline values                                   | Done     |
| 4. Training metrics                                | Done     |
| 5. Data inspection                                 | Partly   |
| 6. Environments                                    | Partly   |
| 7. Performance and recovery                        | Partly   |
| 8. Handout quality                                 | Partly   |
| Documentation (vision, roadmap, checklist, guides) | Done     |
| Phase 2 proposal                                   | Done     |
| Hands-on verification of all of the above          | Not done |
| Windows and Linux verification                     | Not done |

## A. Confirmed issues from the review

The review's table "Fix before asking students to rely on results" has six
findings. The first three were reproduced by the reviewer. All six were
confirmed against the source before being changed.

### A1. Check reports skipped tests as passes

- **Status:** Done.
- **Reproduced:** "2 passed, 3 skipped" was reported as "5 tests passed";
  four skipped tests were reported as four passes, for pytest and for
  unittest.
- **Done:** The Tests line reports the runner's own counts. Skipped,
  expected-failure and unexpected-pass tests are listed apart and are never
  counted as passes. A run where every test was skipped is a warning, not a
  pass. Import errors in test files and a missing pytest have their own
  lines. `src/check/tests.ts`.
- **Verified by:** automated test (`src/check/tests.counts.test.ts`, which
  includes the reviewer's exact outputs; `src/check/tests.test.ts`). Seen in
  the running app: no. Pending verification: see C1.

### A2. Metrics can discard validation results

- **Status:** Done.
- **Reproduced:** `Train Loss: 0.52 | Val Loss: 0.61` produced a single Loss
  series of 0.52. `Epoch [1/10], Step [100/600]` was ignored.
  `Accuracy: 92.5%` produced nothing. "I did it 3 times" became step 3.
  `Error 404` was charted.
- **Done:** See C4.
- **Verified by:** automated test (`src/spawn/metrics.formats.test.ts`,
  `src/spawn/pairs.test.ts`, `src/output/chart.test.ts`). Pending
  verification: see C4.

### A3. Inline values imply a line-by-line trace

- **Status:** Done.
- **Reproduced:** 45 was shown beside both `total = 0` and the later line
  that made it 45.
- **Done:** See C3.
- **Verified by:** automated test (`src/editor/inlineValues/store.test.ts`,
  `decorations.test.ts`, `assignments.test.ts`). Pending verification: see C3.

### A4. Compare can attribute a result to code Python never ran

- **Status:** Done.
- **Confirmed by:** source inspection of the reviewed commit: with "Save all
  files before running" off, the snapshot took the editor's text while
  Python ran the file on disk.
- **Done:** See C2.
- **Verified by:** automated test (`src/spawn/controller.test.ts`). Pending
  verification: see C2.

### A5. The table can change row identities

- **Status:** Done for pandas. Partly for polars (see C5).
- **Confirmed by:** source inspection: pages after the first dropped the
  index and the table invented row numbers; sorting covered loaded rows
  only.
- **Done:** See C5.
- **Verified by:** automated test (`pool_test.py`: 500 shuffled string IDs,
  row 450 keeps its label; `src/output/rich/TableBlock.test.tsx`). Pending
  verification: see C5.

### A6. A project can lend its Python to an unrelated file

- **Status:** Partly.
- **Confirmed by:** the December audit's entry 36, seen in the app then.
- **Done:** A notice above the editor names the project and the Python the
  file will run with, and offers "Open its folder as the project".
  `src/app/OutsideBanner.tsx`.
- **Not done:** The review asked for an explicit choice between opening the
  other folder and continuing. The notice states the fact and offers the
  first; continuing is what happens if the student does nothing. Whether
  Run, Check, the Interactive Console, code help and package installation
  all use the same Python for such a file was not checked in this phase.
- **Verified by:** automated test (`src/app/OutsideBanner.test.ts`, the
  inside/outside rule only). Pending verification: see C6.

### Other points from the review that were acted on

| Point                                                                                                            | Status                                                                                                    | Verified by                                                                                          |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Guide said twenty runs, disk kept ten, runs without metrics were dropped, README said "every run keeps its code" | Done. One rule: the last "Runs to keep" runs per project, in memory and on disk, with or without metrics. | automated test (`runHistory.test.ts`, `runStore.test.ts`); docs by source inspection                 |
| A square whole-number array was given classification accuracy                                                    | Done. Plain array by default, "View as confusion matrix" on offer.                                        | automated test (`views.test.ts`, `RichBlock.test.tsx`, `pool_test.py`); pending verification, see C5 |
| Recheck on dataset cards                                                                                         | Done. The button is "Check again".                                                                        | automated test (`DatasetBlock.test.tsx`, `describe.test.ts`); pending verification, see C5           |
| Training notes mixed observation and diagnosis and implied a saved best model                                    | Done.                                                                                                     | automated test (`health.test.ts`); pending verification, see C4                                      |
| File-size limit for Find in files                                                                                | Done. Files over 2 MB are skipped and counted.                                                            | automated test (`src/brood/search.test.ts`); pending verification, see C7                            |
| Delete through the OS Trash                                                                                      | Partly. macOS and Linux only.                                                                             | automated test (`ops.test.ts`, prompts only); pending verification, see C7 and Platforms             |
| Clear history                                                                                                    | Done.                                                                                                     | automated test (`runStore.test.ts`); pending verification, see C2                                    |
| Now / Next / Later above the historical roadmap                                                                  | Done.                                                                                                     | source inspection (`docs/ROADMAP.md`)                                                                |
| Run versus Console visible early in the guide; overview claimed F5 shows rich DataFrames                         | Done.                                                                                                     | source inspection (`docs/GUIDE.md`)                                                                  |
| Sudoku handout labelled as a sample                                                                              | Done as a label. It was not turned into a full assignment.                                                | source inspection (`examples/tour/README.md`)                                                        |

Points from the review that were **not** acted on are under
[Not done in Phase 1](#not-done-in-phase-1).

## B. Owner features

### B1. Pin Handout

- **Status:** Done. Not seen in the running app.
- **Done:** One Word document can be docked on the left of the code, from
  the "Pin Handout" button in the document's bar, the tab's right-click menu
  or the command list. "Unpin" is in the pane and "Unpin Handout" in the
  command list. Pinning removes the document from the tab strip and shows the
  most recently used code tab; with none open the editor offers "New file"
  and "Open a file". The results move below the code when three columns do
  not fit, and go back on unpin. The divider resizes by drag or arrow keys;
  Enter or double-click resets. The pane folds to a "Handout" strip, by hand
  or by itself when the window is too narrow (handout minimum 240 px, code
  minimum 360 px). Each document has its own scroll position, search text and
  zoom (60% to 250%). Find follows the keyboard. Undo, Redo, Select all,
  Select line and Select Python block do nothing while the keyboard is in a
  handout. The pin is saved with the session and cleared when the project
  closes or changes. A document that cannot be opened gets a plain message.
  No keyboard shortcut is assigned to any of the five commands.
  `src/app/handout.ts`, `src/app/handoutCommands.ts`,
  `src/viewer/DocxView.tsx`, `src/app/App.tsx`, `src/ui/Splitter.tsx`.
- **Verified by:**
  - automated test: `src/app/handout.test.ts` (which tab shows after a pin,
    width limits, results placement and its restore, unpin, clearing with
    the project), `src/viewer/DocxView.test.ts` (zoom steps, the unreadable
    message), `src/app/clutch.test.ts` (session), `src/ui/Splitter.test.ts`
    (arrow keys).
  - seen in the running app: no.
  - source inspection: Find routing in `src/app/editCommands.ts`; the tab
    menu entry in `src/ui/tabCommands.ts`; the narrow-window strip in
    `App.tsx`.
  - pending verification, by hand:
    1. Open `examples/tour` as a project. Open `assignment.docx`, `main.py`
       and `train.py`.
    2. Press **Pin Handout** in the document's bar. Expect the handout on
       the left, the document gone from the tab strip, and the code tab
       used last showing.
    3. Click in the handout, press Ctrl+F (⌘F on macOS), type "Grading".
       Expect the match highlighted and readable.
    4. Zoom the handout to 130%. Expect the code's size unchanged.
    5. Switch between the two code tabs, several times. Expect the
       handout's scroll position, the search and the zoom unchanged.
    6. Type a change in each code file without saving. Run `main.py`
       (it calls `input()`). Expect the answer box to take the keyboard,
       the answer to work, and the keyboard to return to the code.
    7. Press Check (F6). Expect it to check the visible Python file.
    8. Change the theme to a light one and to a dark one. Expect headings,
       tables, code, lists, images and the search highlight to stay
       readable.
    9. Narrow the window step by step. Expect the results to sit below the
       code, then the handout to fold to the "Handout" strip, and the editor
       never squeezed out of view.
    10. Widen the window, press **Unpin**. Expect the document back as a tab
        at the end of the strip, the code still showing with the keyboard in
        it, and the results back where they were before pinning.
    11. Confirm both code files still hold their unsaved changes.
    12. Also: pin from the tab's right-click menu and from Search all
        commands; with the keyboard in the handout press Ctrl+Z and Ctrl+A
        and confirm the code does not change; copy text out of the handout;
        Tab to the divider and resize with the arrow keys; rename or delete
        the `.docx` outside SPAWN, press ⟳ and read the message; close the
        project and confirm the pin is gone; quit with a handout pinned and
        reopen.
- **Left for a later proposal, as the brief says:** local highlights and
  requirement checkboxes.

### B2. Current line length in the status bar

- **Status:** Done. Not seen in the running app.
- **Done:** The status bar reads `Ln 12, Col 5 · 83 chars` for the line the
  primary cursor is on. Unicode code points are counted, so a tab and an
  emoji are one each; indentation and trailing spaces count; the line ending
  does not. The count is neutral by default. Settings › Editor › "Line
  length reference" offers Off (default), 79, 89, 99 and Custom (1 to 9999).
  Above the reference the count gets a tint mixed from the theme's warning
  colour and the text colour; nothing else changes. The tooltip and the
  accessible label name the reference when one is set. The count is hidden
  when no code file is showing. Click still opens Go to line.
  `src/editor/lineLength.ts`, `src/ui/StatusBar.tsx`,
  `src/ui/settings/EditorPane.tsx`.
- **Verified by:**
  - automated test: `src/editor/lineLength.test.ts` (blank lines,
    indentation, trailing spaces, CRLF, tabs, non-BMP characters, exactly at
    and one above a reference, parsing the Custom box).
  - seen in the running app: no.
  - pending verification, by hand:
    1. Type a 120-character line with the reference Off. Expect a plain
       count with no tint.
    2. For 79, 89, 99 and a Custom value: make a line exactly that long
       (no tint) and one longer (tint). Check the tooltip names the
       reference.
    3. Switch between references and back to Off with the cursor on a long
       line. Expect the tint to change at once.
    4. Check a blank line (`0 chars`), an indented line, a line with
       trailing spaces, a file with CRLF line endings, a line with an emoji,
       and a long line with word wrap on (one count for the whole line).
    5. Paste a long line, undo it, switch tabs. Expect the count to follow.
    6. Open a handout tab. Expect the count hidden.
    7. Pin a handout and narrow the window. Expect the status bar readable
       and the layout not shifting when the tint appears.
    8. Look at the tint in a light theme, a dark theme and both
       high-contrast themes. Expect it readable in each.
    9. Type in the Custom box: a valid number, an empty box, 0, letters.
       Expect only valid numbers to take effect.

### B3. Select lines and Python blocks from the line numbers

- **Status:** Done. Not seen in the running app.
- **Done:** Click a line number selects the whole line with its line break.
  Drag or Shift+click extends by whole lines in either direction; a drag
  held above or below the editor scrolls it. Double-click selects the
  smallest enclosing multi-line Python statement or block from the syntax
  tree, with decorators and `elif` / `else` branches; it falls back to the
  line on a syntax error, in a non-Python file, or when the parser takes
  more than 100 ms. On a folded header the hidden lines are selected too.
  "Select line" (Ctrl+L, ⌘L on macOS) and "Select Python block"
  (Ctrl+Shift+B) are in ☰ › Edit and the command list and work with line
  numbers hidden. The line numbers have a tooltip that explains the
  gestures. The fold gutter and the cell gutter keep their own clicks.
  Selecting never runs code. `src/editor/lineSelect.ts`,
  `src/editor/lineNumbers.ts`, `src/app/editCommands.ts`.
- **Verified by:**
  - automated test: `src/editor/lineSelect.test.ts` (nested blocks,
    `if` / `elif` / `else`, decorators, multi-line calls, comments, blank
    lines, invalid syntax, the last line, reverse selection, folds,
    non-Python files), `src/editor/lineNumbers.test.ts` (the commands).
  - seen in the running app: no.
  - pending verification, by hand:
    1. Click a line number; copy, cut, Tab and Shift+Tab on the selection.
    2. Click a blank line's number. Expect a visible highlight.
    3. Click the last line of a file with no final line break. Expect no
       text added.
    4. Drag down across line numbers, then up past the starting line. Drag
       past the top and bottom edges and expect the editor to scroll.
    5. Shift+click a number above and below the selected line.
    6. Double-click the number of: a `def` line with a decorator, an inner
       `for`, an `elif` line, a line inside a multi-line call, a comment, a
       blank line, a line in a file with a syntax error. Expect the block,
       or the line where there is no block.
    7. Check the first click of a double-click does not get in the way:
       double-click at normal and at slow speed.
    8. Repeat 6 with word wrap on and with a folded function.
    9. In a `.txt` file, double-click selects the line.
    10. Hide line numbers in Settings and use Ctrl+L and Ctrl+Shift+B.
    11. Confirm clicks on the fold arrows and the cell run buttons still do
        their own thing, and that nothing runs from a selection.
    12. Hover the line numbers and read the tooltip.
    13. On macOS and on Linux, confirm ⌘L / Ctrl+L and ⌘⇧B / Ctrl+Shift+B
        reach SPAWN and are not taken by the system or the window manager.

## C. Other Phase 1 work

### C1. Check Before Submitting

- **Status:** Done. Not seen in the running app.
- **Done:** See A1. Also: the Check tab states what was checked in one line
  (the file as saved on disk, or the last saved version; the Python and its
  path; the folder; where the tests ran if elsewhere) and, with every
  result, one sentence on what a passing check does and does not show.
  `src/check/model.ts`, `src/check/CheckPanel.tsx`.
- **Verified by:** automated test (`tests.counts.test.ts`: mixed results,
  all skipped, collection errors, missing pytest, xfail and xpass, for
  pytest and unittest; `model.test.ts`; `runner.saved.test.ts`). Seen in the
  running app: no. Pending verification, by hand:
  1. In a project with pytest installed, write a test file with two passing
     tests and three `@pytest.mark.skip` tests. Press F6. Expect "2 tests
     passed, 3 skipped", green.
  2. Skip all of them. Expect a yellow line saying no tests ran.
  3. Add `import nosuchmodule` to the test file. Expect a red line saying
     the tests could not be loaded.
  4. Select a Python without pytest, with tests that `import pytest`.
     Expect a yellow line saying pytest is not installed.
  5. Repeat 1 and 2 with `unittest` tests and `@unittest.skip`.
  6. Read the "what was checked" line and compare the file, Python and
     folder with the status bar.
  7. Make an unsaved change and press F6. Expect the line to say the last
     saved version ran.

### C2. Run history

- **Status:** Done. Not seen in the running app.
- **Done:** A run's kept code is read from disk when the run starts, so it
  is what Python ran. With "Save all files before running" off and unsaved
  edits, the output says the last saved version was used, and the run is
  marked "Ran saved version" in the runs strip and in the code diff. A run
  records its file, Python, folder, arguments, time, exit code and outcome
  even when the file could not be read; such a run has no kept code. Compare
  says when two runs used different Pythons or folders
  (`src/spawn/environmentDiff.ts`). One retention rule: the last "Runs to
  keep for comparison" runs per project (default 5, up to 20), in memory and
  on disk, with or without metrics; eight projects on disk. "Clear history"
  in the Metrics tab and as a command, with a confirmation. The code diff
  states what a run does not keep.
- **Verified by:** automated test (`controller.test.ts`,
  `environmentDiff.test.ts`, `runHistory.test.ts`, `runStore.test.ts`,
  `compare.test.ts`). Seen in the running app: no. Pending verification, by
  hand:
  1. Turn off Settings › Run › "Save all files before running". Save
     `train.py` with `LR = 0.15`. Type `0.015` without saving. Press F5.
     Expect the output line about the saved version, "Ran saved version" in
     the runs strip, and 0.15 in the kept code when compared.
  2. Run twice with different interpreters selected. Compare. Expect one
     sentence naming both Pythons (not two).
  3. Change the folder the program runs in, run, compare. Expect the
     folders sentence.
  4. Run a script that prints no metrics. Expect it in the runs strip.
  5. Set "Runs to keep" to 2, run three times. Expect two kept. Quit and
     reopen. Expect the same two.
  6. Press "Clear history", read the confirmation, choose Keep, then clear.
     Expect the strip empty and still empty after a restart.
- **Known loose ends:** the saved-version warning covers the file that was
  run, not unsaved files it imports. `runs.json` could reach roughly 32 MB in
  the worst case (8 projects × 20 runs × 200 KB of code). Lowering "Runs to
  keep" takes effect at the next run.

### C3. Inline values

- **Status:** Done. Not seen in the running app.
- **Done:** A label is what the Interactive Console holds now, and each name
  is shown at most once: on the last top-level line that assigned it, in the
  run that assigned it most recently, across cells and files. Loop variables
  are never labelled. A line inside a branch or loop is labelled only when
  the run visibly created or changed the name. A failed run labels nothing.
  The tooltip begins by saying the value is the console's current one and
  not a record of the line. Variables is unchanged. Execution tracing is
  left for Phase 2. `src/editor/inlineValues/`.
- **Verified by:** automated test (`store.test.ts`: repeated names, loops,
  branches, failed cells, edits, a name shared by two files;
  `decorations.test.ts`; `assignments.test.ts`). Seen in the running app:
  no. Pending verification, by hand, in a real console:
  1. Run a cell with `total = 0`, a loop adding to `total`, and
     `total = total + 45` afterwards. Expect one label, on the last line.
  2. Run a cell with only the loop. Expect no label on the loop line and
     `total` in Variables.
  3. Run a cell with an `if` whose branch is skipped. Expect no label in
     the branch.
  4. Run a cell that raises half way. Expect no labels from it.
  5. Assign the same name in two files. Expect the label only in the file
     that ran last.
  6. Hover a label and read the tooltip.
- **Behaviour change to know about:** fewer labels are shown than before. An
  accumulator loop shows none.

### C4. Training metrics

- **Status:** Done. Not seen in the running app.
- **Done:** All five example lines from the brief are read, from the parser
  through chart grouping: training and validation series stay apart and
  share a chart; `Epoch [1/10]` and `Step [100/600]` are read and the step
  is shown beside the epoch; a value printed with `%` keeps its unit on
  axes, legends and in kept runs; `1.23e-04` is read. Ordinary prose is not
  charted: "I did it 3 times", a traceback's last line, a bare `Error 404`
  without an epoch or step. Ambiguous duplicate names on a line chart
  neither. Compare says percentage points for accuracy-like metrics and a
  relative percentage for others. Training notes state the observation
  first and the possibility second; none mentions a saved or best model;
  library terms such as `requires_grad` are gone. `src/spawn/metrics.ts`,
  `pairs.ts`, `compare.ts`, `health.ts`, `healthText.ts`.
- **Verified by:** automated test (`metrics.formats.test.ts`,
  `metrics.test.ts`, `pairs.test.ts`, `chart.test.ts`, `compare.test.ts`,
  `health.test.ts`). Seen in the running app: no. Pending verification, by
  hand:
  1. Run a script that prints the brief's five lines in a loop of ten
     epochs. Expect one chart with Train Loss and Val Loss, an Accuracy
     chart with `%` on the axis, and epoch and step in the header.
  2. Run `examples/tour/overfit.py`. Read the note: observation first,
     "This can indicate overfitting" second, no mention of a best model.
  3. Run a script that prints "Error 404" and "I did it 3 times" and no
     metrics. Expect no chart and no switch to the Metrics tab.
  4. Compare two runs whose accuracy differs. Expect "percentage points".
  5. Compare two runs printed with `%`, quit, reopen, compare again. Expect
     the `%` kept.
- **Known limit:** a step counter printed without a total (`step 100`, no
  `/600`) restarts each epoch, so that curve zigzags. **Unresolved.**
- **Test expectations that changed on purpose:** four strings in
  `compare.test.ts` and nine in `health.test.ts` asserted the old percentage
  and diagnosis wording.

### C5. Data inspection

- **Status:** Partly. Not seen in the running app.
- **Done:** Every page of a pandas table carries the DataFrame's own index.
  Sorting a column sorts the whole table in the console (pandas and plain
  Python tables, up to 2,000,000 rows, stable, missing values last) and the
  caption says "across all N rows"; otherwise it sorts the loaded rows and
  says so with the reason. Column headings are buttons with `aria-sort`;
  "Clear sort". A page that fails to load says why, keeps the loaded rows
  and offers "Retry". A table from before a console restart is refused with
  a message. Square whole-number arrays and 3-D float arrays show as plain
  arrays with "View as confusion matrix" / "View as images" on offer; the
  special view is automatic only with evidence, and says what the evidence
  is. Dataset cards have "Check again", say when and after which cell they
  were made, show the target as a guess with its reason and a "Target
  column" list, and word imbalance and leakage as possibilities. Displayed
  DataFrames are held by weak reference. Limits with visible notes: 200
  columns sent, 50 summarised, statistics from the first 1,000,000 rows,
  text cells cut at 300 characters.
- **Not done:** whole-table sorting for polars (it sorts the loaded rows and
  says so; the polars path was not tested with a real polars install). A
  confusion matrix built by a scikit-learn call that leaves no label lists
  in the console cannot be recognised, so it shows as a plain array with the
  button.
- **Verified by:** automated test (`pool_test.py`, `TableBlock.test.tsx`,
  `rich.test.ts`, `views.test.ts`, `RichBlock.test.tsx`,
  `DatasetBlock.test.tsx`, `describe.test.ts`, `checks.test.ts`). Measured
  by the implementer outside the app: displaying a 5 × 20,000 frame went
  from 813 ms to 10 ms. Seen in the running app: no. Pending verification,
  by hand:
  1. In the console, make a 500-row DataFrame with shuffled string IDs as
     the index. Scroll to the end. Expect the real IDs on every row.
  2. Sort a column. Expect "across all 500 rows". Click again, and a third
     time. Press "Clear sort".
  3. Show a table, restart the console, scroll the old table. Expect the
     message and no wrong rows.
  4. Show `np.eye(3, dtype=int)`. Expect an array card and "View as
     confusion matrix"; switch and switch back.
  5. Show `pd.crosstab` of two named label Series. Expect the matrix with a
     "Shown as a confusion matrix because" line.
  6. Load a frame with missing values, read the card, fill them with
     `fillna`, press "Check again". Expect the missing-values finding gone
     and the caption saying it was checked again.
  7. Change "Target column" to another column, to "No target", and back to
     "Guess for me".
  8. Show a frame with 300 columns. Expect the note about 200 columns.
  9. With polars installed, sort a polars table larger than 200 rows.
     Expect the "rows loaded so far" caption.
- **Behaviour change to know about:** a table shown from a temporary value
  (`df[df.x > 3]` as the last line of a cell) can load more rows only until
  the console's `_` is replaced by the next value. After that it says the
  table is no longer in memory.

### C6. Environments

- **Status:** Partly. Not seen in the running app.
- **Done:** The notice for a file outside the project (A6).
- **Already resolved before this phase (evidence in `POLISH_AUDIT.md`):**
  Python paths are always absolute, the project's `.venv` is preferred, and
  a missing selected Python falls back. Environment creation with uv and
  without uv (`python -m venv`) was recorded there as seen working in the
  app on 2026-12-11 (audit entries 18 and 19).
- **Not done in this phase:** no new check that Run, Check, the Interactive
  Console, code help and package installation agree for a file outside the
  project; no change to missing-Python setup; environment creation with and
  without uv was not verified again; per-project choices were not reviewed.
- **Verified by:** automated test for the notice's rule only. Pending
  verification, by hand:
  1. Open project A (with a `.venv`). Open a `.py` file from folder B,
     which has its own `.venv` with a package A lacks. Expect the notice
     naming A's Python.
  2. Run the file. Expect it to use A's Python (the import fails), as the
     notice said.
  3. Press "Open its folder as the project". Expect B's `.venv` selected
     and the import to work.
  4. Check a file path with a Windows separator on Windows (see Platforms).
  5. On a machine with no Python at all, start SPAWN and follow what it
     offers. On a machine with Python and no uv, create an environment from
     the picker. With uv, the same. Record what happens.

### C7. Performance and recovery

- **Status:** Partly. Not seen in the running app.
- **Done:**
  - Delete in Files moves to the Trash: macOS by moving into `~/.Trash`
    (no "Put Back" record), Linux through `gio trash`. Where that fails,
    and on Windows where it is not implemented, a second prompt explains
    and asks before deleting for good. No new dependency.
    `src-tauri/src/trash.rs`, `src/brood/ops.ts`.
  - Find in files skips files over 2 MB and says how many.
  - Displayed DataFrames are no longer kept alive by SPAWN (C5).
  - Every divider can be resized from the keyboard.
  - The ☰ › View › Theme submenu opens the theme picker and no longer lists
    every theme. Submenus no longer scroll; the scrolling had clipped the
    Theme list (reported by the owner on an XPS).
- **Not done:** see [Not done in Phase 1](#not-done-in-phase-1). Nothing
  was measured before and after in the running app in this phase.
- **Verified by:** automated test (`ops.test.ts` for the two prompts,
  `search.test.ts` for the size rule and summary, `Splitter.test.ts`; three
  Rust tests in `trash.rs`, not run for this page). Seen in the running app:
  no. Pending verification, by hand:
  1. macOS: delete a file in Files. Find it in the Trash. Drag it back.
     Delete a file with the same name twice and expect two entries.
  2. macOS: delete a file on an external disk. Expect the second prompt.
  3. Delete a folder holding a file with unsaved changes. Expect the
     prompt to say they will be lost, and the tab to close.
  4. Put a 5 MB `.csv` in a project and search for a word it contains.
     Expect it skipped and counted.
  5. Open ☰ › View › Theme at a small window height. Expect three entries,
     none cut off. Open the picker and preview with the arrow keys.

### C8. Handout quality

- **Status:** Partly. Not seen in the running app.
- **Done:** Pin Handout (B1), per-document search, zoom and scroll, and a
  plain message for a document that cannot be opened. The Word file is never
  modified. Conversion limits are shown as before: a note at the top of the
  document lists what the converter could not carry over.
- **Not done:** the audit of mixed Word content across themes (explicit text
  colours, highlights, tables, code, images, lists, equations, in light and
  dark themes). It needs the running app and a test document with all of
  those; `assignment.docx` is small. **Unresolved** until done.
- **Verified by:** automated test (as B1; `docx.test.ts` and `find.test.ts`
  predate this phase). Pending verification, by hand: B1 step 8, with a Word
  file that has coloured text, a highlighted phrase, a table, a code
  paragraph, an image, a nested list and an equation, in one light theme, one
  dark theme and one high-contrast theme. Check that images are not inverted
  and that search matches are readable on highlighted text.

## Platforms not tested

Nothing in this phase was run by hand on any platform. The automated tests
ran on macOS. CI runs the frontend and Rust tests on Linux and builds on all
three systems; that has not happened for this branch because it has not been
pushed. Windows has never been run by hand (see `POLISH_AUDIT.md`).

Procedure, the same on each system unless noted:

1. Build: `npm install`, then `npm run tauri build` (Omarchy:
   `npm run install:linux`). Run `npm run check` first.
2. Run the console tests against the system's Python:
   `python3 src-tauri/src/pool/pool_test.py <python>` (on Windows, `py`
   in place of `python3`, and the full path of a `python.exe`).
3. Work through the hands-on steps of B1, B2, B3 and C1 to C8 above.
4. Then the platform-specific checks below.

### macOS

- **Trash.** Delete a file and a folder. Confirm both are in the Trash and
  can be dragged back. Confirm Finder's "Put Back" is absent (expected: no
  record is written). Delete a file on an external or network volume and
  confirm the second prompt appears and "Keep" leaves the file.
- **Shortcuts.** ⌘L selects the line and ⌘⇧B selects the block. Confirm
  neither is taken by the system menu bar SPAWN keeps on macOS.
- **Find.** ⌘F in the handout opens the handout's find box; ⌘F in the code
  opens the editor's.
- **WKWebView.** The handout's zoom uses the CSS `zoom` property. Confirm
  text, tables and images scale together.

### Linux and Omarchy

- **Trash and `gio`.** Run `which gio`. On Omarchy and other systems with
  GLib it should exist. Delete a file; confirm with `gio list trash://` or
  the file manager. Then test without it: start SPAWN with a `PATH` that
  has no `gio` and delete a file. Expect the second prompt with the reason
  "the gio tool is not installed", and "Keep" to leave the file.
- **Shortcuts on a tiling window manager.** Hyprland, Sway and others bind
  many Super and some Ctrl chords. Confirm Ctrl+L and Ctrl+Shift+B reach
  SPAWN. If the window manager takes one, record which.
- **The handout pane on a tiling window manager.** Pin a handout, then let
  the window manager resize SPAWN: tile it to half and to a third of the
  screen, and move it between a wide and a narrow monitor. Expect the
  results to stay usable, the handout to fold to the strip when the work
  area is under 600 px wide, to come back when widened, and the editor never
  to be narrower than 360 px. Click the strip while it is folded for lack
  of room: the document should open in a tab.
- **WebKitGTK.** Confirm the handout zoom, the status bar tint
  (`color-mix`), and the line-number drag with the pointer leaving the
  window. Repeat once with `SPAWN_SAFE_RENDER=1`.
- **Theme.** On Omarchy with the Omarchy theme, change the system theme
  with a handout pinned and confirm the handout follows.

### Windows

- **Trash.** Not implemented. Delete a file. Expect the first prompt, then
  the second prompt saying SPAWN could not move it to the Trash, then
  "Delete for good" to delete and "Keep" to leave the file. Confirm nothing
  is deleted without the second answer.
- **Shortcuts.** Ctrl+L and Ctrl+Shift+B in WebView2. Confirm WebView2 does
  not take Ctrl+L or Ctrl+Shift+B for itself.
- **The notice for a file outside the project.** Paths use `\`. Open a
  project on `C:\` and a file from another folder and from another drive.
  Expect the notice for both and not for a file inside the project.
- **CRLF.** Open a CRLF file and confirm the line length does not count the
  line ending, and that line selection includes the whole line break.
- **Console tests.** Run `pool_test.py` with a Windows Python.
- **Everything else.** Windows has had no hands-on use, so the full B and C
  lists apply.

## Not done in Phase 1

Checked against the brief's items, the review and the implementation notes.

From the brief's item 6 (Environments):

- An explicit "continue with this project's Python" choice for a file
  outside the project. Only a notice with one button exists.
- A check that Run, Check, the Interactive Console, pyright and package
  installation stay consistent for such a file.
- Improving missing-Python setup.
- Verifying environment creation with and without uv. The earlier audit
  recorded both as seen working; this phase did not repeat it.
- Reviewing that per-project choices are preserved.

From the brief's item 7 (Performance and recovery):

- Measuring the output flood again. The audit's figure of about 1.7 GB in
  the web view stands unverified; the review asked for a re-measure on a
  smaller laptop with an unsaved tab open.
- Stop responsiveness during a flood.
- Console interrupt and restart recovery.
- Unsaved changes: no new work. The three-button Save prompt and Save as
  were built and merged before this phase.
- Dialog focus (audit entry 49: Escape can stop working, focus is not
  returned).
- Failed file operations in general. Only delete was changed.
- "Measure before and after": no measurement was made in the app.
- The Windows Recycle Bin.
- "Put Back" for files trashed on macOS.

From the brief's other items and the review:

- Pinning a baseline run (review; now in the Phase 2 proposal).
- Whole-table sorting for polars.
- The steps-without-a-total zigzag in charts.
- The audit of mixed Word content across themes (item 8).
- "Run · fresh Python" and "Cell · console remembers variables" labels in
  the results, and "Restart and run through this cell" (review; Phase 2
  proposal, execution state).
- The example scripts `dataframe.py` and `torch_train.py` still catch the
  import error, print a terminal command and exit successfully, so the
  in-app install card never appears for them (review).
- Putting the first useful explanation of an error within view on small
  screens (review).
- A jump to the first failed assertion inside Check (review).
- A package list inside the Python picker (review).
- Quieter hardware and environment details in the status bar (review).
- A downloadable pilot build and the clean-machine tests (review, release
  item 1). The draft v0.1.0 release is not published.
- Splitting the guide into a short first project and a reference (review,
  release item 2). The guide gained an early Run versus Console section but
  is still one document.
- Filtering repeated "Regenerate changelog" entries in the changelog
  generator (review, release item 3).
- Turning the Sudoku handout into a complete assignment (review, release
  item 4). It is labelled as a sample.
- Workflow tests across the TypeScript and Python boundary in CI, a kernel
  smoke test in CI, and manual release checks per system (review, release
  item 5). `pool_test.py` exists and is run by hand.
- The five-student pilot (review).
- Audit entries 37 (double-clicking a `.py` file while SPAWN runs), 40
  (pasted tabs and non-breaking spaces) and 43 (non-Python files get Python
  behaviour).
- Local highlights and requirement checkboxes in a handout (the brief leaves
  them for a later proposal).

Size notes: `src-tauri/src/pool/pool.py` is about 1,600 lines (allowed as a
single script, see ARCHITECTURE.md) and `src/spawn/metrics.ts` is 565 lines,
past the 300-line guideline.

## Decisions for the owner

1. **Phase 2.** Review [PHASE2_PROPOSAL.md](PHASE2_PROPOSAL.md). Its open
   questions include: the debugger engine (`bdb` on `sys.settrace`
   recommended, replacing the debugpy / DAP plan); whether F5 ignores
   breakpoints and which key starts debugging; where variables are shown;
   whether to call `__repr__`; scikit-learn in the first-model example;
   example names and data; the minimum Python (3.9); the order of Phase 2
   work; whether to keep Clear variables; and Python helpers in CI.
2. **Shortcuts.** Select line is Ctrl+L and Select Python block is
   Ctrl+Shift+B. Ctrl+Shift+L was avoided because the editor already uses it
   for "select all matches". Confirm or choose others. Pin Handout has no
   shortcut: should it?
3. **The Trash on Windows.** It needs either a dependency (the best-known
   crate, `trash`, is marked unmaintained) or hand-written calls to the
   Windows shell API. Until then Windows deletes for good after two prompts.
4. **The Trash on macOS.** Files are moved into `~/.Trash` without a "Put
   Back" record. A record needs Finder scripting or a system API. Is the
   current behaviour acceptable?
5. **A file outside the project.** Is a notice with "Open its folder as the
   project" enough, or should SPAWN stop and ask before the first run, as
   the review suggests?
6. **A pinned handout in a very narrow window.** Under 600 px of work area
   the handout folds to a strip. Clicking the strip then puts the document
   back in a tab and shows it, so it can always be read. The alternative is
   to let the handout cover the code for a moment. Which is better on a
   small laptop or a tiled window?
7. **Fewer inline values.** Labels are now shown only where they are
   certainly right, so loops that accumulate show none. Is that the right
   trade until per-line tracing exists?
8. **Run history size.** Default 5 runs, up to 20, for 8 projects, each with
   up to 200 KB of code: about 32 MB of `runs.json` at worst. Keep, or cap
   lower?
9. **The sample handout.** Keep `assignment.docx` as a labelled sample, or
   build it into a complete assignment with starter code, puzzles and
   tests? Should Try an example copy it?
10. **The guide.** Split it into a short first project and a reference, as
    the review asks?
11. **The console tests in CI.** `pool_test.py` is run by hand. Adding it
    to CI needs Python and, for the full run, numpy, pandas and matplotlib
    on the runners.
12. **The release.** The v0.1.0 draft on GitHub is unpublished. Publishing
    is the owner's step, and should wait for the hands-on pass.
