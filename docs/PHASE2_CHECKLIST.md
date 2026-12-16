# Phase 2 checklist

_Written 2026-12-15 against branch `phase-2` at `7470ec8`. Phase 2 is the work
proposed in [PHASE2_PROPOSAL.md](PHASE2_PROPOSAL.md)._

Two parts of the proposal have been built: section 2 (execution state) and
section 3 (examples). This page lists each piece of those two parts with its
status, what was done, and how it was verified. The rest of the proposal (the
debugger, the additions to run comparison, the data explorer, model
visualisation) is not built and is not on this page, except under
[Not done](#not-done-in-phase-2-so-far).

## How to read "Verified by"

Five kinds of evidence are kept apart, the same five as in
[PHASE1_CHECKLIST.md](PHASE1_CHECKLIST.md). A count of passing tests is not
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

**A short hands-on pass was made on macOS on 2026-12-15**, in a release
build of this branch, in a scratch project with pandas. It covered only the
rows below. Every other hands-on line on this page is still "pending
verification"; where a section says "Not seen in the running app" and this
table says otherwise, the table is newer.

| Seen in the running app (macOS, release build, 2026-12-15)                                               | Result |
| -------------------------------------------------------------------------------------------------------- | ------ |
| A cell's output starts with `Cell · lines 14 to 32 · the console remembers variables`                    | works  |
| `Console started. It has no variables yet.` appears once after the console starts                        | works  |
| F5 output starts with `Run · fresh Python · 2_inspect_and_fix.py`                                        | works  |
| The cell marker shows `running…`, then `▶ run · ran 20:29`                                               | works  |
| After editing a line: marker `▶ run · edited since it ran`, output label gains `· edited since this ran` | works  |
| Status bar `Console busy`, then `Console ready, 1 variable`                                              | works  |
| Exercise 2, cell 1: prints `(121, 5)` and 6 missing in `weight_g`; the dataset card says the same        | works  |

Not reached: the start page cards (they copy into the real `Documents/SPAWN
Examples` and rename an existing tour folder, so they were left for the
owner), every menu command (Restart, Clear Variables, Inspect State, the ▾
menu), the out-of-order mark, tooltips, exercises 1, 3, 4 and 5 inside the
app, Linux and Windows.

`npm run check` passed at `7470ec8` (1104 frontend tests, 45 Rust tests) and
the macOS release build succeeded, both run by the lead.

The hands-on steps on this page were written from the source code while this
page was written. They have not been tried, so a step may turn out to
describe the app slightly wrongly. Correct the step when that happens, and
record what was seen.

Automated evidence:

| What                                                                          | Result                                 | Evidence                                                                                                                              |
| ----------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend tests (`npx vitest run`)                                             | 1104 tests in 115 files, all passing   | automated test. Reported in the build notes, and run again on macOS on 2026-12-15 at `7470ec8` while this page was written.           |
| Console tests (`pool_test.py`) with numpy, pandas, matplotlib                 | 147 checks, 0 failures, on Python 3.12 | automated test. Reported in the build notes. Not run again for this page.                                                             |
| Console tests without packages                                                | 65 checks, 0 failures, on Python 3.9   | automated test. Reported in the build notes, and run again on macOS with Python 3.9.6 while this page was written (65 ok, 1 skipped). |
| Example tests (`examples/run_examples.py`) on Python 3.9 and 3.12             | 112 passed, 0 failed, 7 skipped        | automated test. Reported in the build notes. See the two rows below for what the skips hide.                                          |
| Example tests on a bare Python 3.9.6 alone                                    | 47 passed, 0 failed, 6 skipped         | automated test. Run on macOS while this page was written. Exercises 2 and 3 were skipped: no pandas.                                  |
| `examples/tour/torch_train.py`                                                | never executed                         | unresolved. No Python used for the tests had torch. The script only checks that the file is valid Python.                             |
| Exercises 2 and 3 with pandas 2.x                                             | not tried                              | unresolved. The build notes record this without naming the pandas version that was used.                                              |
| `npm run check` as a whole (eslint, tsc, vitest, clippy, rustfmt, cargo test) | passes at the tip of `phase-2`         | automated test. Reported in the build notes. Not run again for this page.                                                             |
| Release build                                                                 | not built for this branch              | unresolved.                                                                                                                           |

The console tests and the example tests are not part of `npm run check` or
CI. See [CONTRIBUTING.md](../CONTRIBUTING.md#the-console-tests).

## Status at a glance

| Item                                                                 | Status   |
| -------------------------------------------------------------------- | -------- |
| A1. Labels on every block of results                                 | Partly   |
| A2. "Edited since this ran"                                          | Done     |
| A3. Cell states on the run button                                    | Done     |
| A4. Console state in the status bar                                  | Done     |
| A5. Restart and run commands, and the question before a restart      | Done     |
| A6. Clear Variables                                                  | Done     |
| A7. Inspect State                                                    | Done     |
| A8. Run All Cells Above runs cell by cell                            | Done     |
| B1. Two example sets on the start page                               | Done     |
| B2. "My first model": five exercises and `fruit.csv`                 | Done     |
| B3. Fixes to the tour examples                                       | Done     |
| B4. The tour folder renamed to `feature tour`                        | Done     |
| B5. `examples/run_examples.py`                                       | Done     |
| Documentation (guide, README, CONTRIBUTING, roadmap, this checklist) | Done     |
| Hands-on verification of all of the above                            | Not done |
| Windows and Linux verification                                       | Not done |

## A. Execution state (proposal section 2)

Commit `7470ec8`. The words are in `src/pool/labels.ts` and
`src/pool/cellState.ts`, and both files are pure so the wording is tested.

### A1. Labels on every block of results

- **Status:** Partly. Not seen in the running app.
- **Done:** Each block in the Output tab starts with one line in three
  parts. Run writes `Run · fresh Python · train.py`. A cell writes
  `Cell · lines 12 to 20 · the console remembers variables`. A selection or
  a single line writes
  `Selection · line 14 · the console remembers variables`. The whole file in the console writes
  `File in the console · train.py · the console remembers variables`. The
  first block after a console starts is followed once by
  `Console started. It has no variables yet.`; after a restart the line is
  `Console restarted. It has no variables.` Hovering a label line shows one sentence: "A new
  Python process. Nothing from earlier runs or from the console exists in
  it." or "Variables from every cell you have run since the console started
  are still there, including ones whose code you have since changed or
  deleted." Cells, selections and files wait their turn, so the output of
  one never lands under the label of the next. `src/pool/labels.ts`,
  `src/pool/runPiece.ts`, `src/spawn/controller.ts`, `src/spawn/output.ts`,
  `src/output/OutputConsole.tsx`, `src/pool/live.ts`.
- **Not built:** the word Run or Console in the results header; the
  `Check · fresh Python · train.py` label in the Check tab (the wording
  exists in `labels.ts` and nothing uses it); a separate tooltip on each
  phrase (the whole line has one).
- **Changed on the way:** the old lines `Running train.py`,
  `run cell · train.py:12–20` and `console ready · Python 3.12` are gone.
  The Python version is no longer in the Output tab; it is in Inspect State
  (A7).
- **Verified by:**
  - automated test: `src/pool/labels.test.ts` ("result labels"),
    `src/pool/runPiece.test.ts` (the label is written before the cell's
    output; the second cell waits), `src/spawn/outputBlocks.test.ts` (lines
    are filed under their block), `src/pool/live.state.test.ts` (the
    started and restarted lines are said once).
  - seen in the running app: no.
  - source inspection: the tooltip is set on the finished rows by
    `markRows` in `src/output/OutputConsole.tsx`. No test draws the rows.
  - pending verification, by hand:
    1. Open `Documents/SPAWN Examples/feature tour/train.py` and press F5.
       Expect the first line of the Output tab to read
       `Run · fresh Python · train.py`.
    2. Hover that line. Expect the tooltip "A new Python process. Nothing
       from earlier runs or from the console exists in it."
    3. Open `my first model/2_inspect_and_fix.py` in a project whose Python
       has pandas. Click in cell 1 and press Shift+Enter. Expect a line of
       the form `Cell · lines N to M · the console remembers variables`
       with the cell's own line numbers, then
       `Console started. It has no variables yet.`, then the output.
    4. Hover the label. Expect the sentence that starts "Variables from
       every cell you have run since the console started".
    5. Run cell 2. Expect its own label, and no second "Console started"
       line.
    6. Put the cursor on one line and press Alt+Enter. Expect
       `Selection · line N · the console remembers variables`. Select three
       lines and press Alt+Enter. Expect `lines N to M`.
    7. Press Ctrl+Shift+F5. Expect a line that starts
       `File in the console · 2_inspect_and_fix.py ·` and ends
       `the console remembers variables`.
    8. Press Shift+Enter on three cells quickly, one after another. Expect
       three labels, each followed by its own output, in order.
    9. Read the labels in one light theme and one dark theme, and in a
       narrow results panel. Expect them to wrap and stay readable.
    10. Confirm that no line reads "Running", "run cell" or
        "console ready".

### A2. "Edited since this ran"

- **Status:** Done. Not seen in the running app.
- **Done:** For everything sent to the console, SPAWN keeps the text that
  ran and where it sat in the file, carried through later edits. When the
  text there now differs, the block's label gains
  ` · edited since this ran` and every line of the block is drawn in the muted text colour. A
  table, chart or other rich block shows the note above itself. The tooltip
  reads "The code that produced this has been edited since it ran. What is
  shown here came from the earlier code." Blank lines added or removed at
  the end are not an edit. Undoing the change removes the note. A block from
  Run is never marked. The last 200 runs are tracked.
  `src/pool/cellState.ts`, `src/pool/execTracker.ts`,
  `src/spawn/output.ts`, `src/output/OutputConsole.tsx`,
  `src/output/OutputPanel.css`.
- **Verified by:**
  - automated test: `src/pool/cellState.test.ts` ("edited results", "keeps
    a result with its cell when lines are added above it", "forgets a
    result whose cell was deleted"), `src/spawn/outputBlocks.test.ts`
    ("marks a block as edited on its label and its lines, and takes the mark
    back", "never adds the edited note to a block from Run"),
    `src/pool/labels.test.ts` ("adds the edited note once and takes it away
    again").
  - seen in the running app: no.
  - source inspection: the muted colour and the note above a rich block are
    CSS in `src/output/OutputPanel.css`. No test covers how they look.
  - pending verification, by hand:
    1. Run cell 1 of `2_inspect_and_fix.py` so a table and a Dataset check
       card are on screen.
    2. Change a line in cell 1. Expect the label to gain
       ` · edited since this ran`, the printed lines to turn muted, and the
       table and the card to show "edited since this ran" above themselves.
    3. Hover a muted line. Expect the sentence that starts "The code that
       produced this has been edited since it ran."
    4. Press Ctrl+Z until the cell is as it was. Expect the note and the
       muted colour to go.
    5. Add two blank lines at the end of the cell. Expect no note.
    6. Add five lines above the cell, in the cell before it. Expect no note
       on this cell's block, and the note on the other cell's block if it
       had run.
    7. Run a file with F5, then edit it. Expect the Run block not to change.
    8. Check the muted text against the background in a light, a dark and a
       high-contrast theme. Expect it to stay readable.

### A3. Cell states on the run button

- **Status:** Done. Not seen in the running app.
- **Done:** The run button at the end of each `# %%` line (and on line 1
  for the lines above the first marker) reads `▶ run`, `running…`,
  `▶ run · ran 14:02`, `▶ run · error 14:02`, `▶ run · edited since it ran`
  or `▶ run · ran before the cell above`. Each has a tooltip that says what
  was observed and, for the last one, what it can mean: "Its result may
  depend on values the cell above has since replaced." Every cell goes back
  to `▶ run` when the console stops, restarts or has its variables cleared.
  States are kept apart by file. `src/pool/cellState.ts`,
  `src/editor/cellDecorations.ts`, `src/editor/Editor.css`.
- **Verified by:**
  - automated test: `src/pool/cellState.test.ts` ("cell states", "what the
    marker line shows", including "words the order note as an observation
    and a possibility, not a verdict").
  - seen in the running app: no.
  - source inspection: the widget in `src/editor/cellDecorations.ts` and
    its colours in `Editor.css`. No test draws the button.
  - pending verification, by hand:
    1. Open `2_inspect_and_fix.py`. Expect every run button to read `▶ run`.
    2. Run cell 1. Expect `running…` while it runs, then
       `▶ run · ran HH:MM` with the current time.
    3. Run cells 2 and 3. Then run cell 1 again. Expect cells 2 and 3 to
       read `▶ run · ran before the cell above`.
    4. Hover one of them. Expect a sentence ending "Its result may depend
       on values the cell above has since replaced."
    5. Run cells 2 and 3 again in order. Expect both back to
       `▶ run · ran HH:MM`.
    6. Edit cell 2. Expect `▶ run · edited since it ran`.
    7. Add a cell that divides by zero and run it. Expect
       `▶ run · error HH:MM`.
    8. Restart the console from ☰ › Console. Expect every button back to
       `▶ run`.
    9. Switch to another file with cells and back. Expect each file to keep
       its own states.
    10. Check that the button text does not push code out of view on a
        long `# %%` line, and that the error and edited colours can be told
        apart in a light and a dark theme.

### A4. Console state in the status bar

- **Status:** Done. Not seen in the running app.
- **Done:** The console item reads `Console off`, `Console starting`,
  `Console ready, empty`, `Console ready, 1 variable`,
  `Console ready, 7 variables`, `Console busy` or `Console stopped`. The
  count is the length of the list in the Variables tab. The tooltip for a
  ready console says how many variables it holds. Clicking a stopped
  console restarts it; otherwise a click shows the Variables tab. The top of
  the Variables tab shows the same state. "Console error" was renamed
  "Console stopped". `src/pool/status.ts`, `src/pool/cellState.ts`,
  `src/pool/VariablesPane.tsx`.
- **Verified by:**
  - automated test: `src/pool/status.test.ts`, `src/pool/cellState.test.ts`
    ("console state").
  - seen in the running app: no.
  - pending verification, by hand:
    1. Start SPAWN. Expect `Console off`.
    2. Run a cell that sets two variables. Expect `Console starting`, then
       `Console busy`, then `Console ready, 2 variables`.
    3. Hover the item. Expect "holds 2 variables from the code you have run
       in it".
    4. Restart the console. Expect `Console ready, empty`.
    5. Run a cell containing `import os; os._exit(1)`. Expect
       `Console stopped`. Click it. Expect the console to restart.
    6. Narrow the window. Expect the longer text not to push other status
       bar items off the screen.

### A5. Restart and run commands, and the question before a restart

- **Status:** Done. Not seen in the running app.
- **Done:** ☰ › Console and Search all commands gained **Restart and Run
  All** and **Restart and Run Through This Cell**. Both restart the console
  and then run the file's cells from the top, one run per cell, and stop at
  the first cell that fails with the line "The cell at lines 12 to 20 did
  not finish, so the cells below it were not run." The same two commands are
  in a small menu on each cell, opened with the ▾ beside the run button or
  a right-click on the run button. **Restart Interactive Console** and the
  restart button in the Variables tab now ask first when the console holds
  variables: "Restart the console? These 7 variables will be cleared: df,
  model, X, y and 3 more. Files on disk are not changed." The buttons are
  "Restart" (or "Restart and run") and "Keep variables". An empty console
  restarts without a question. None of the commands has a keyboard
  shortcut. `src/pool/stateCommands.ts`, `src/pool/commands.ts`,
  `src/app/appMenus.ts`, `src/editor/cellDecorations.ts`.
- **Verified by:**
  - automated test: `src/pool/stateCommands.test.ts` ("restarts an empty
    console without asking", "asks before restarting a console that holds
    variables, naming them", "keeps the console when the answer is no",
    "restarts and runs every cell from the top, one run per cell", "stops at
    the first cell that fails and says the rest were not run", "stops after
    the chosen cell", "runs nothing when the console could not start
    again"), `src/pool/labels.test.ts` ("questions before something is
    lost").
  - seen in the running app: no.
  - source inspection: the menu entries in `src/app/appMenus.ts`; the ▾
    menu in `src/pool/commands.ts`.
  - pending verification, by hand:
    1. With an empty console, choose ☰ › Console › Restart Interactive
       Console. Expect no question.
    2. Run cell 1 of `2_inspect_and_fix.py`. Choose Restart Interactive
       Console. Expect the question, naming `df`. Press
       **Keep variables**. Expect nothing to change.
    3. Choose it again and press **Restart**. Expect the line
       `Console restarted. It has no variables.` and an empty Variables tab.
    4. Run cell 1 again. Choose Restart and Run All and press **Restart and
       run**. Expect three labelled blocks in order, and all three buttons
       reading `▶ run · ran HH:MM`.
    5. Put the cursor in cell 2 and choose Restart and Run Through This
       Cell. Expect cells 1 and 2 to run and cell 3 to read `▶ run`.
    6. Press the ▾ beside cell 2's run button. Expect a menu with the two
       commands. Right-click the run button. Expect the same menu.
    7. Break cell 2 (add `1 / 0` as its first line) and choose Restart and
       Run All. Expect cell 1 to run, cell 2 to show the error, the line
       "The cell at lines ... did not finish, so the cells below it were not
       run.", and cell 3 still `▶ run`.
    8. Press the bin icon in the Variables tab while the console holds
       variables. Expect the same question.
    9. Use the keyboard only: open each command from Search all commands
       and answer the question with Tab, Enter and Escape.

### A6. Clear Variables

- **Status:** Done. Not seen in the running app. Whether to keep this
  command is question 9 for the owner.
- **Done:** ☰ › Console › Clear Variables removes every name the student's
  code made, without restarting Python. It asks first when there are
  variables: "Clear 7 variables? Imported libraries stay loaded, and
  settings changed inside them (random seeds, plot styles) are not reset.
  Restart for a completely fresh start." The buttons are "Clear variables"
  and "Keep variables". Afterwards the Output tab reads "Variables cleared.
  Imported libraries are still loaded." and every cell reads `▶ run`. The
  command is enabled only while the console is ready. In `pool.py` the
  `clear_variables` op deletes every name that does not start with two
  underscores (this includes the names of imported modules, such as `pd`),
  drops the tables, arrays and matrices the console was holding for the
  Output tab, and collects garbage. A table from before the clear says "This
  table was removed when the Interactive Console's variables were cleared.
  Run the cell again." If the console does not answer, a notice says "The
  Interactive Console did not answer, so nothing was cleared."
  `src-tauri/src/pool/pool.py`, `src/pool/live.ts`,
  `src/pool/stateCommands.ts`.
- **Verified by:**
  - automated test: `src-tauri/src/pool/pool_test.py` (the `clear_variables`
    op: the student's names go, Python and its modules stay),
    `src/pool/stateCommands.test.ts` ("clears an empty console without
    asking", "asks before clearing variables, and says what a clear does not
    reset", "says so when the console did not answer the clear", "only
    offers Clear Variables while the console is ready"),
    `src/pool/live.state.test.ts`, `src/pool/runPiece.test.ts` ("keeps the
    queue after a clear, which is not a restart").
  - seen in the running app: no.
  - pending verification, by hand:
    1. Run cells 1 and 2 of `2_inspect_and_fix.py`. Choose Clear Variables.
       Expect the question with the count. Press **Keep variables**. Expect
       nothing to change.
    2. Choose it again and press **Clear variables**. Expect the "Variables
       cleared" line, an empty Variables tab, `Console ready, empty`, and
       every run button back to `▶ run`.
    3. Scroll the table from cell 1 to load more rows, or sort it. Expect
       the message that the table was removed when the variables were
       cleared.
    4. Run a cell containing only `df`. Expect `NameError`. Run a cell
       containing only `pd`. Expect `NameError` too.
    5. In a new console run `import random; random.seed(1)`, clear, then
       run `import random; print(random.random())` twice with a clear
       between. Expect different numbers: the seed was not reset.
    6. Expect the inline values beside the code and the hover cards to
       disappear after the clear.
    7. While a cell is running, open ☰ › Console. Expect Clear Variables to
       be greyed out.

### A7. Inspect State

- **Status:** Done. Not seen in the running app.
- **Done:** ☰ › Console › Inspect State ("Inspect Interactive Console
  State" in Search all commands) opens the Variables tab with a summary
  above the list: `Python 3.12.4 (/path/to/python)`; "Started at 14:02. Code
  has run in it 3 times, from train.py."; "Working folder: ..."; and, for
  the file in the editor, sentences such as "In train.py, the cell at line
  12 has been edited since it ran." or "In train.py, no cell has been edited
  since it ran, and none ran before a cell above it." With no console it
  reads "The Interactive Console is not running. Run a cell to start it."
  The × hides it. It asks nothing and changes nothing. The count is of
  finished runs of any kind, failed ones included. It is not a count of
  cells. `src/pool/inspectState.ts`, `src/pool/ConsoleSummary.tsx`,
  `src-tauri/src/pool/pool.py` (the `state` op).
- **Verified by:**
  - automated test: `src/pool/inspectState.test.ts`,
    `src/pool/stateCommands.test.ts` ("opens the Variables tab with the
    summary for Inspect state, and asks nothing"), `pool_test.py` (the
    `state` op), `src/pool/live.state.test.ts`.
  - seen in the running app: no.
  - source inspection: the layout in `src/pool/VariablesPane.css`.
  - pending verification, by hand:
    1. With the console off, choose Inspect State. Expect the Variables tab
       with "The Interactive Console is not running. Run a cell to start
       it."
    2. Run two cells. Expect the summary to update by itself: the Python
       version and path, the start time, "Code has run in it twice" or
       "2 times", the file name, and the working folder.
    3. Edit one cell that ran. Expect a sentence naming its first line.
    4. Check that a long interpreter path wraps inside a narrow sidebar.
    5. Press ×. Expect the summary to go and the list to stay.

### A8. Run All Cells Above runs cell by cell

- **Status:** Done. Not seen in the running app.
- **Done:** ☰ › Console › Run All Cells Above used to join the cells into
  one piece of code. It now runs each cell from the top down to the cell
  the cursor is in as its own run, in the console as it is (no restart),
  and stops at the first failure. Each cell gets its own label and state.
  Empty cells are skipped. `src/pool/commands.ts`,
  `src/pool/stateCommands.ts` (`runCellsThrough`).
- **Verified by:**
  - automated test: `src/pool/stateCommands.test.ts` covers
    `runCellsThrough` through the restart commands. No test calls Run All
    Cells Above itself.
  - seen in the running app: no.
  - source inspection: `spawnAbove` in `src/pool/commands.ts` calls
    `runCellsThrough` with the cursor's cell.
  - pending verification, by hand:
    1. Put the cursor in cell 3 of `2_inspect_and_fix.py` and choose Run
       All Cells Above. Expect three labelled blocks, and no restart
       question.
    2. Break cell 1 and repeat. Expect cell 1's error, the "did not finish"
       line, and cells 2 and 3 not run.

## B. Examples (proposal section 3)

Commit `bd1afeb`.

### B1. Two example sets on the start page

- **Status:** Done. Not seen in the running app.
- **Done:** The start page has "New file" and "Open a project", then the
  heading "Try an example" with two buttons: "Python basics" ("Nine short
  programs, from Hello onwards") and "My first model" ("Five exercises: look
  at a small table, fix it, train a model on it"). Either one copies all
  three sets to `Documents/SPAWN Examples` (basics at the top, then the
  folders `my first model` and `feature tour`), opens that folder as the
  project and opens `01_hello.py` or `my first model/1_count_empty_cells.py`.
  A file that already exists is never overwritten; a deleted one comes back.
  `make_fruit.py` is not copied. If copying fails, a notice starts "Could
  not open the examples:". `src/app/Welcome.tsx`, `src/app/examples.ts`.
- **Verified by:**
  - automated test: `src/app/Welcome.test.tsx` ("offers two starting points
    under one heading", "opens the set that was picked", "keeps New file and
    Open a project beside them", "says so in plain words when the examples
    cannot be copied"), `src/app/examples.test.ts` ("Try an example").
  - seen in the running app: no.
  - source inspection: the layout in `src/app/Welcome.css`.
  - pending verification, by hand:
    1. Move any existing `Documents/SPAWN Examples` folder aside. Start
       SPAWN with no project. Expect two buttons, the heading "Try an
       example", and two more buttons with the hints above.
    2. Check the page at a narrow window width, and in a light and a dark
       theme. Expect the four buttons to stay readable and reachable with
       Tab.
    3. Press **My first model**. Expect `1_count_empty_cells.py` open, and
       Files showing the nine basics files, `my first model` and
       `feature tour`.
    4. Expect `my first model` to hold the five exercises, `fruit.csv` and
       `README.md`, and no `make_fruit.py`.
    5. Close the project and press **Python basics**. Expect `01_hello.py`
       open in the same folder.
    6. Change `01_hello.py`, save, delete `02_variables.py`, close the
       project and press **Python basics** again. Expect the change kept and
       `02_variables.py` back.

### B2. "My first model": five exercises and `fruit.csv`

- **Status:** Done. Not seen in the running app. Not tried on students.
- **Done:** `examples/first_model/` holds five ordinary scripts, `fruit.csv`
  (121 rows of made-up apples and oranges with planted gaps and mistakes),
  a `README.md`, and `make_fruit.py`, which writes the CSV from a fixed
  seed. Exercises 1, 4 and 5 need no packages. Exercises 2 and 3 need
  pandas and import it plainly. The prompts are comments that ask for a
  guess before running, with a line such as `# My guess:` to write on.
  Nothing is tracked or checked. Exercise 3 trains a classifier written in
  plain Python.
- **Differs from the proposal:** exercise 4 says "In the Metrics tab, press
  Compare and tick the two runs.", because "Compare with previous run" is
  not built. In exercise 2, `pd.to_numeric` changes nothing, because pandas
  already reads `n/a` as missing; the exercise says so.
- **Verified by:**
  - automated test: `examples/run_examples.py` runs all five and checks the
    numbers the comments quote: exercise 1 prints 5 empty cells for
    `weight_g`, 3 for `width_mm` and 1 for `kind`; exercise 2 loads
    `(121, 5)` and reports 6 missing in `weight_g`; exercise 3 prints "113
    fruits left after cleaning" and "Right: 104 of 113 fruits. Accuracy:
    0.920"; exercise 4 ends "epoch 60/60 loss: 0.1674 acc: 0.953" with
    `LR = 0.15` and "epoch 60/60 loss: 0.4119 acc: 0.953" with `LR = 0.015`;
    exercise 5 ends with `val_acc: 0.940` and `val_acc: 0.950`. Also
    `src/app/examples.test.ts` ("hold the five first-model exercises, their
    table and a README, and not the generator", "write every first-model
    exercise as a plain script with its prompts in comments").
  - seen in the running app: no. What SPAWN shows around the exercises (the
    Dataset check card, the Metrics charts, Compare, the error card for a
    missing pandas) has not been looked at with these files.
  - unresolved: pandas 2.x was not tried. Whether a beginner can follow the
    prompts is not known.
  - pending verification, by hand:
    1. Exercise 1: click `fruit.csv` in Files. Expect it to open as text.
       Run the exercise with F5. Expect "121 rows", then `weight_g: 5 empty`,
       `width_mm: 3 empty` and `kind: 1 empty` among the lines.
    2. Exercise 2, in a project whose Python has no pandas: run cell 1.
       Expect `ModuleNotFoundError` and an error card that offers to install
       pandas. Install it and run the cell again.
    3. Exercise 2, cell 1: expect `(121, 5)`, the table, and a card
       "Dataset check: df" that reports 6 missing in `weight_g` and says
       "Target (a guess)" with the column `kind`.
    4. Exercise 2, cell 2: expect no new card. Press **Check again** on the
       card. Expect `kind` to have two distinct values now.
    5. Exercise 2, cell 3: expect a new card by itself, because the table
       changed size. Then follow the two "Try this" prompts and confirm
       each instruction can be carried out as written.
    6. Exercise 3: run with F5. Expect "113 fruits left after cleaning",
       loss and accuracy curves in the Metrics tab, "Right: 104 of 113
       fruits. Accuracy: 0.920", and a list of 9 wrong fruits with ids that
       can be found in `fruit.csv`.
    7. Exercise 4: run with F5. Change `LR` to 0.015 and run again. In the
       Metrics tab press **Compare** and tick the two runs. Expect the
       comparison to name the changed line and show loss 0.1674 and 0.4119
       with accuracy 0.953 for both.
    8. Exercise 5: run with both learning rates. Expect `loss` and
       `val_loss` on one chart and `acc` and `val_acc` on another, and
       final `val_acc` of 0.940 and 0.950.
    9. Read every prompt as a beginner would. Note any that names a button
       or a tab that is not where the prompt says.
    10. Run `python 1_count_empty_cells.py` in a terminal from the folder.
        Expect the same output as in SPAWN.

### B3. Fixes to the tour examples

- **Status:** Done. Not seen in the running app.
- **Done:** `overfit.py` says in its docstring and in its first printed
  lines that it is a simulation: "This is a simulation: the numbers come
  from formulas, not from a model." Before its fixed accuracy it prints "The
  next number is part of the simulation too. Nothing was measured."
  `dataframe.py` and `torch_train.py` no longer catch a missing package,
  print a terminal command and exit successfully. They import pandas and
  torch plainly, so a missing package stops the run with
  `ModuleNotFoundError`. `examples/tour/README.md` follows.
- **Verified by:**
  - automated test: `src/app/examples.test.ts` ("let a missing package fail
    with the real error in the tour too", "say that overfit.py is a
    simulation, in its docstring and in what it prints");
    `examples/run_examples.py` runs `overfit.py` and, where pandas is
    installed, `dataframe.py`.
  - unresolved: `torch_train.py` has never been executed by any test.
  - seen in the running app: no.
  - pending verification, by hand:
    1. Run `feature tour/overfit.py`. Expect the two simulation lines first
       and the Metrics charts as before.
    2. With a Python that has no pandas, run `dataframe.py`. Expect
       `ModuleNotFoundError` and the error card with its install button.
       Install and run again. Expect the DataFrame printed as text.
    3. With a Python that has no torch, run `torch_train.py`. Expect the
       same error and card.
    4. With a Python that has torch, run `torch_train.py`. Expect it to
       finish, the loss in the Metrics tab, and the torch version and
       device in the status bar. This is the only check of that file.

### B4. The tour folder renamed to `feature tour`

- **Status:** Done. Not seen in the running app. Whether the rename is
  acceptable is a decision for the owner (below).
- **Done:** The tour is copied to `Documents/SPAWN Examples/feature tour`.
  It was `more (data and machine learning)`. When the old folder exists and
  the new one does not, SPAWN renames the old folder, so the student's files
  come along. When both exist, both are left alone. When the rename fails,
  the old folder stays and the tour is copied under the new name beside it.
  `src/app/examples.ts` (`carryOverOldTour`).
- **Known consequences:** recent-file entries under Continue that point
  into the old folder name stop working. Because existing files are never
  overwritten, a student's older copies of `overfit.py`, `dataframe.py` and
  `torch_train.py` keep the old behaviour until the student deletes them
  and chooses an example again.
- **Verified by:**
  - automated test: `src/app/examples.test.ts` ("renames a tour folder from
    before the rename, keeping the student's files", "leaves both folders
    alone when the old and the new tour both exist", "keeps the old folder
    and still opens the examples when the rename fails").
  - seen in the running app: no.
  - pending verification, by hand:
    1. Make `Documents/SPAWN Examples/more (data and machine learning)` by
       hand with a changed `train.py` and a file of your own in it. Open the
       changed `train.py` in SPAWN so it is under Continue, then close the
       project.
    2. Press **Python basics**. Expect the folder to be called
       `feature tour`, with your changed `train.py` and your own file in
       it, and no folder under the old name.
    3. Close the project and click the old `train.py` entry under Continue.
       Record what SPAWN says. It is expected not to open.
    4. Repeat step 1 with both folder names present. Expect both left as
       they are.
    5. On Windows, repeat step 1 with a file from the old folder open in
       another program. Expect the old folder kept and `feature tour`
       created beside it.

### B5. `examples/run_examples.py`

- **Status:** Done.
- **Done:** A standard-library script for contributors. For each Python it
  is given, it copies `examples/` to a temporary folder, runs every `.py`
  file from its own folder with `time.sleep` switched off, answers
  `input()`, expects the error from the files that fail on purpose, skips
  and reports files whose package is missing, checks that `make_fruit.py`
  still writes the `fruit.csv` in the repository, and checks that the
  numbers in the exercise comments still come out and are still quoted. It
  is described in [CONTRIBUTING.md](../CONTRIBUTING.md#the-example-tests).
- **Verified by:**
  - automated test: the script is the test. 112 passed, 0 failed, 7 skipped
    on Python 3.9 and 3.12 together, as reported in the build notes; 47
    passed, 0 failed, 6 skipped on a bare Python 3.9.6 while this page was
    written.
  - unresolved: it is not part of `npm run check` or CI, so nothing runs it
    unless a person does. It has not been run on Linux or Windows.

## Platforms not tested

Nothing in this phase was run by hand on any platform. The automated tests
ran on macOS. This branch has not been pushed, so CI has not run for it.
Windows has never been run by hand (see `POLISH_AUDIT.md`).

Procedure, the same on each system unless noted:

1. Build: `npm install`, then `npm run tauri build` (Omarchy:
   `npm run install:linux`). Run `npm run check` first.
2. Run the console tests against the system's Python:
   `python3 src-tauri/src/pool/pool_test.py <python>` (on Windows, `py` in
   place of `python3`, and the full path of a `python.exe`).
3. Run the example tests the same way:
   `python3 examples/run_examples.py <python> <python with pandas>`.
4. Work through the hands-on steps of A1 to A8 and B1 to B4 above.
5. Then the platform-specific checks below.

### macOS

- **The `·` and `▶` characters.** Confirm the label lines and the run
  buttons draw them in the editor font and the UI font, with no missing
  glyph box.
- **The system menu bar.** SPAWN keeps a small menu bar on macOS. Confirm
  the new Console commands are reachable from ☰ › Console, and record
  whether the system menu bar lists them.
- **Documents access.** The first copy to `Documents/SPAWN Examples` can
  raise a system permission prompt. Confirm that both example buttons work
  after allowing it, and read the notice after refusing it.

### Linux and Omarchy

- **WebKitGTK.** Confirm the muted block, the note above a table, the ▾
  button beside the run button and its menu, and the summary above the
  variable list. Repeat once with `SPAWN_SAFE_RENDER=1`.
- **Documents folder.** On a system where the Documents folder has another
  name or does not exist, press an example button and record where the
  files go or what the notice says.
- **Tiling window managers.** Tile SPAWN to a third of the screen. Confirm
  the start page's four buttons, the status bar text
  `Console ready, 7 variables` and the label lines stay usable.
- **Theme.** With the Omarchy theme, change the system theme while a muted
  block is on screen and confirm it stays readable.

### Windows

- **The folder rename.** Step 5 of B4: a file open in another program
  blocks a rename on Windows. Confirm the fallback.
- **Paths.** Example names are joined with `/` in the bundle and split for
  the file system. Confirm `my first model\1_count_empty_cells.py` opens,
  and that exercise 1 finds `fruit.csv` beside it.
- **Line endings.** `fruit.csv` is written as bundled. Confirm exercise 1
  still prints 121 rows and the same counts if an editor or git has turned
  its line endings into CRLF.
- **Labels in file paths with `\`.** Confirm a cell label and Inspect
  State's file names show the file name only, not the whole path.
- **Tests.** Run `pool_test.py` and `run_examples.py` with a Windows Python.
- **Everything else.** Windows has had no hands-on use, so the full A and B
  lists apply.

## Not done in Phase 2 so far

From section 2 of the proposal (execution state):

- The word Run, Debug or Console in the results header.
- The `Check · fresh Python · train.py` label in the Check tab.
- A tooltip on each phrase of a label. The whole line has one tooltip.
- A test that calls Run All Cells Above itself.
- Any test that draws the label rows, the run button or the summary. The
  words are tested; how they look is not.

From section 3 (examples):

- "Compare with previous run". Exercises 4 and 5 use Compare and ticking
  two runs.
- Running `torch_train.py`.
- Trying exercises 2 and 3 with pandas 2.x.
- Trying the exercises on students. The proposal sets aside most of a week
  for this.
- Running `run_examples.py` in CI.
- Copying `assignment.docx` with the tour. Unchanged from Phase 1.

The rest of the proposal. None of it is started:

- Section 1, the visual debugger, including its stage 0 spike.
- Section 4, the data explorer.
- Section 5, the additions to run comparison: "Compare with previous run",
  a pinned baseline, names and notes, the code diff beside the metrics, the
  environment block and the fixed line about limits.
- Section 6, model visualisation (a plan only).

Across both:

- The hands-on pass. Nothing has been seen in the running app.
- A release build of this branch.
- Linux and Windows.
- The open items of [PHASE1_CHECKLIST.md](PHASE1_CHECKLIST.md) are still
  open. This phase did not change them.

## Decisions for the owner

Questions 1, 2 and 3 of the proposal's section 8 were accepted as
recommended on 2026-12-15. That is not yet a go-ahead to build the debugger.
Still open:

1. **The key for Debug File** (the open part of question 2). The proposal
   suggests Ctrl+F5 and notes that VS Code uses that chord for the opposite,
   run without debugging.
2. **Question 4: may the debugger call a student's `__repr__`?**
   Recommended: not by default; show the class name and fields, and offer
   "Show repr" per value.
3. **Question 5: should "My first model" use scikit-learn?** Recommended:
   no for the first set. The set was built that way: exercise 3 trains a
   classifier written in plain Python and the set needs only pandas. A
   different answer means rewriting exercise 3.
4. **Question 6: example names and data.** The set was built with the names
   "Python basics" and "My first model" and a synthetic `fruit.csv` written
   by `make_fruit.py`. Confirm, or name the alternative.
5. **Question 7: does the minimum Python stay 3.9?** Recommended: yes. Both
   pieces built so far run on 3.9.
6. **Question 8: the order of Phase 2 work.** The recommended first two
   items are the two that are now built. Next in the recommended order: the
   debugger stages 0 to 3, then experiment comparison, then the data
   explorer.
7. **Question 9: keep Clear Variables?** It was built as recommended: in
   the Console menu, with wording that says what it does not reset, and
   Restart as the action on buttons. It also removes the names of imported
   modules, so `pd` must be imported again. Keep it, or drop it and keep
   only Restart?
8. **Question 10: should CI run the Python helpers on 3.9 to 3.14?**
   Recommended: yes. There is now a second script that would belong in that
   job, `examples/run_examples.py`, and it needs pandas on the runner to
   cover exercises 2 and 3.
9. **Renaming an existing examples folder.** Choosing an example renames a
   student's `more (data and machine learning)` folder to `feature tour`.
   Their files come along, but recent-file entries that point into the old
   name stop working, and their older copies of the three fixed tour files
   are not replaced. Is that acceptable? The alternatives are to leave the
   old folder alone and copy the tour beside it under the new name, or to
   keep the old folder name.
10. **The three pieces of section 2 that were left out** (the results
    header word, the Check tab label, per-phrase tooltips). Build them, or
    drop them from the proposal?
11. **The hands-on pass.** Nothing in Phase 2 has been seen in the running
    app. Should more of the proposal be built before that pass, or after?
