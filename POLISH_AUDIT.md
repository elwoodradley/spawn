# SPAWN polish audit

Written 2026-12-11 against `main` at `10294d5`, on branch `polish-pass`.

The question behind every entry: does this make it easier for someone writing
their first Python program, or taking their first steps in data science, to
keep going instead of giving up?

## Summary (end of the first session, 2026-12-11)

Of 93 entries: 8 fixed and seen working in the app, 43 fixed with tests but
not yet exercised by hand, 7 partly fixed, 35 open. Tests went from 593 to
730 and all pass, with lint, type checks, `cargo clippy` and `cargo test`
clean. The console's own test file passes on Python 3.9, 3.12 and 3.14.
Everything is on the branch `polish-pass`; nothing is pushed or merged.

The fixes were committed in twelve groups by area, not one commit per entry
as planned: several entries changed the same files, and splitting them by
hand risked commits that did not build. Each commit message lists its
entries.

### What was fixed

- **A runaway program no longer freezes SPAWN** (1). Output is paced to what
  the screen can draw, so `while True: print()` slows itself down and Stop
  works. A 200,000-line program finishes in about 16 s.
- **The editor no longer writes bugs or moves the cursor** (2, 3). Enter does
  not turn `break` into `breakpoint`; Save and Run leave the cursor alone.
- **Run always ends and always explains itself** (5, 13, 14, 15, 16, 17, 59).
  No stuck "running"; the Output tab comes back for a question or an error;
  the answer box takes the keyboard when a question appears and gives it back
  to the code afterwards; "Your program ran without printing anything".
- **A visible Clear button** in the results header (11).
- **Work is harder to lose** (6, 7, 9, 10, 32 step 1). Undo cannot change a
  hidden file; library files are not opened from tracebacks; Delete says it
  is permanent; autosave failures are reported; Quit asks when a program is
  running.
- **The console keeps its variables** (8, 45, 53). One interrupt per press;
  a syntax error in a cell points at the right line.
- **Error cards** (20, 26 to 31). About twenty new cards, regexes checked
  against real output from Python 3.9 to 3.14, and plainer wording.
- **Check** (23, 65). No red for files the program creates or guards.
- **Wording and small polish** (22, 25, 33, 34, 38, 41, 48, 50, 51, 60 to 63,
  67, 68, 73, 75, 76, 77, 79, 83). Plain status bar and settings labels, one
  name per thing (Results, Output, Metrics, Files), tabs kept in view.
- **Documentation** (93). README and guide match the app.

### Still not right

- **Memory during a flood.** The app stays responsive, but the web view still
  held about 1.7 GB while a program printed for ever. It no longer grows
  without limit. A windowed output list would fix it (86).
- **Charts under Run** (12) still open in a separate Python window.
- **The Install button** (18) is still offered for Homebrew and uv-managed
  Pythons, where it fails. Waiting on decision 2.
- **A misspelled part of a known package** (21, `sklearn.cross_validation`)
  now says the right thing but still shows an Install button, because an
  existing test requires one for `cv2.aruco`.
- **Tests in a `tests/` folder without pytest** (24) now give a warning that
  says why, but still do not run; the fix is blocked by a test that asserts
  the `-t .` argument.
- **Dialogs** (49): shortcuts no longer fire behind them, but Escape can
  still stop working and focus is not returned on close.
- **Save / Don't save / Cancel** (32 step 2) is not done; prompts still only
  offer to discard or go back.
- **Wording** (66): file-open errors, the Word viewer's raw errors and run
  comparison percentages are unchanged.
- **The "›" rail** beside the editor (70) is still there.

### What remains, in order

1. Decisions 1 to 5 below, plus two more that came up: whether opening a
   project should close the previous project's tabs (35), and whether the two
   tests named above may change.
2. Entries 12, 18, 19, 36, 37: the first hour of a data-science beginner.
3. Entries 40, 43, 47: pasted tabs, non-Python files, Save as.
4. Entries 35, 39, 42, 44, 46, 52, 54 to 58.
5. Tiers 4 to 6.

### Could not verify

See the section at the end. In short: nothing on Windows or Linux in this
pass; the ☰ menu, Settings, Check, the examples and the console's tables and
charts were not exercised by hand, because the app could only be driven in
the background.

### The three things to do next

1. **Charts inside the results when you press Run** (12). It is the first
   thing a data-science beginner does, and today it looks like a hang.
2. **Make setting up a project work without uv and without knowing what an
   environment is** (18, 19, 58): one button, plain words, `python -m venv`
   as the fallback, conda Pythons found.
3. **A hands-on pass on Omarchy**, using the app in the foreground, to turn
   the 43 "fixed, not exercised by hand" entries into verified ones and to
   cover the menus, Settings and Check.

## How this was done

- **Code:** every non-test file in `src/` and `src-tauri/src/` was read in
  full, split across five reviewers (Rust host and console; output and run;
  error cards, Check, environments and examples; app shell, UI and themes;
  editor, code help, viewer and docs).
- **By hand, in the real app** (macOS build of `10294d5`): start page, New
  file, opening files and projects, twelve deliberate beginner errors,
  `input()` six ways, an infinite loop, Stop, the side-by-side and stacked
  layouts, the move button, a pandas + matplotlib + scikit-learn script through
  Run, and one console cell.
- **By experiment:** 234 beginner mistakes run on Python 3.9 to 3.14 and 94
  numpy / pandas / scikit-learn / torch mistakes on 3.12, each fed through
  SPAWN's own error matcher; the console helper (`pool.py`) driven directly for
  interrupt and syntax-error cases; CodeMirror run headless for the cursor and
  completion findings.

Each entry says how it was established: **seen** (in the running app),
**reproduced** (by experiment outside the app), or **read** (from the code).

Size: S = under an hour, M = a few hours, L = a day or more.
Entries are sorted by impact on a beginner divided by effort, highest first.
`[ ]` open, `[x]` fixed and seen working in the running app, `[~]` fixed with
tests passing but not exercised by hand in the app, `[p]` partly fixed (the
summary says what is left).

---

## Tier 1: can freeze the app, lose work, or write bugs into the student's code

- [x] **1. A program that prints forever freezes SPAWN** (seen). `while True:
print("still going")`: after 30 s the web view held 6.3 GB, the timer stuck
      at 16.2 s, Stop could not be clicked, and it was still catching up a minute
      after the Python process was killed. Where: `src-tauri/src/proc/child.rs:88-110`
      (`Channel::send` never blocks, so the 256-slot queue limits nothing),
      `src/spawn/output.ts:173-198`. Why: this is the classic first-week mistake,
      and the only way out is force-quitting the editor with unsaved work in it.
      Fix: flow control. Rust batches adjacent chunks and waits for the page to
      acknowledge each batch before sending the next, so a flooding program is
      slowed by its own pipe; Stop discards what is still queued; `flush` drops
      surplus lines before they reach the store. Size M.
- [~] **2. Enter turns `break` into `breakpoint`** (reproduced). Without
  pyright running, typing `break`, `continue`, `name` or `except` and pressing
  Enter inserts `breakpoint`, `ConnectionRefusedError`, `NameError`,
  `Exception`. Where: `src/editor/completionKeys.ts:39-46`. Why: the editor
  writes a bug the student did not type; `breakpoint` is valid, so the loop
  never ends and no error explains it. Fix: when the typed word is a complete
  Python keyword, Enter closes the list and makes a new line. Size S.
- [~] **3. Save or Run throws the cursor to line 1** (reproduced). Any save of
  a file with no final newline replaces the whole document. Where:
  `src/editor/documents.ts:165-173`. Why: fix a typo, press Run, keep typing,
  and the letters land at the top of the file. Fix: minimal edits (append the
  newline; delete trailing blanks per line). Size S.
- [~] **4. A chart with float-noise values hangs the window** (reproduced).
  `sum: 1.0`, `sum: 0.9999999999999999`, `sum: 1.0` makes `niceTicks` loop
  until memory runs out. Where: `src/output/chart.ts:5-20`. Fix: bail out when
  the step cannot advance; cap the tick count. Size S.
- [~] **5. Run can stay "running" forever and Stop cannot recover it** (read).
  If the script leaves anything behind that holds its output pipe
  (`subprocess.Popen`, `webbrowser.open` on Linux), the exit is never
  reported; Stop removes the handle and is ignored afterwards. Where:
  `src-tauri/src/proc/child.rs:112-140`, `src-tauri/src/proc/mod.rs:165-171`,
  `src/spawn/controller.ts:131`. Fix: bounded wait for the pipes after exit,
  then report the exit anyway; keep the handle until the run task ends; a
  missing process on Stop is not an error (also fixes the red "could not stop:
  no such process" when Stop is pressed as the program ends). Size S.
- [~] **6. Undo, Redo and Select all act on a hidden file** (read). With a
  `.docx` tab active the editor still holds the previous file, and the next
  Run saves the change. Where: `src/editor/Editor.tsx:51-55`,
  `src/app/editCommands.ts:15`, `src/pool/commands.ts:141`. Fix: those commands
  need a real code tab. Size S.
- [~] **7. Traceback links open library files as editable tabs** (read). A
  stray keystroke in `site-packages/pandas/...` is written to disk by the next
  Run. Where: `src/spawn/output.ts:276-280`, `src/errors/frames.ts:5`. Fix: do
  not link library frames; show them dimmed. Size S.
- [~] **8. Interrupting the console can lose every variable** (reproduced).
  SPAWN sends two interrupts; the second can land after the cell finished,
  leaving "busy" forever, and the next press kills the console with the loaded
  dataset. Where: `src-tauri/src/pool/pool.py:902-967, 1166-1200`,
  `src/pool/live.ts:123-129`. Fix: one interrupt path guarded by a flag; always
  send `done`. Size M.
- [~] **9. Delete in Files is permanent and does not say so** (read). It skips
  the Trash, removes whole folders, and drops unsaved tabs under them. Where:
  `src/brood/ops.ts:98-109`. Fix: say "for good, not to the Trash", name the
  buttons Delete / Keep, mention unsaved changes. Size S.
- [~] **10. Autosave on tab or window switch fails silently** (read). Where:
  `src/app/App.tsx:118-120`, `src/editor/Editor.tsx:45-47`. Fix: report it the
  way the timed autosave does. Size S.

## Tier 2: a beginner would not know what happened or what to do

- [x] **11. The Clear button is hidden in the "⋯" menu** (seen; owner request).
      Where: `src/output/OutputPanel.tsx:163-171`. Fix: a visible Clear button in
      the results header. Size S.
- [ ] **12. Run on a chart script opens a separate Python window and looks
      stuck** (seen). `plt.show()` under Run opens "python — Figure 1" on top of
      other apps and the run waits until it is closed. Inline charts only work in
      the Interactive Console. Why: the first thing a data-science beginner does.
      Fix: give Run the same inline figure path as the console. Size L.
- [~] **13. A counting loop flips the panel to Metrics and hides the output
  and the question** (read). `Score: 10` printed three times counts as a
  curve. Where: `src/output/OutputPanel.tsx:76-92`. Fix: switch only for
  metric-like names or real progress; come back to Output when the program
  asks a question or fails. Size S.
- [~] **14. Run pressed while the Check tab is showing: output never appears**
  (read). Where: `src/output/OutputPanel.tsx:40-45, 95-99`. Size S.
- [x] **15. Run steals the keyboard and never gives it back** (read). Every
      Run moves focus to the answer box; when the run ends focus is nowhere.
      Where: `src/spawn/controller.ts:124`, `src/output/StdinRow.tsx:24-36`. Fix:
      do not move focus on Run; return it to the editor on finish. Size S.
- [~] **16. "Type your answer" appears on any unfinished printed line**
  (seen). `print("Loading", end="")` or a chunk cut mid-line shows an answer
  box. Where: `src/spawn/output.ts:192-196`. Fix: only after the line has been
  quiet for a moment. Size S.
- [~] **17. A program that prints nothing ends with no explanation** (read).
  Where: `src/spawn/controller.ts:224-226`. Fix: "Your program ran without
  printing anything. Use print(...) to show a result." Size S.
- [ ] **18. The Install button fails on Homebrew and uv-managed Pythons**
      (reproduced). The command is refused as "externally managed" and the card
      says "exited with code 2". Where: `src/errors/install.ts:46-81`. Fix: treat
      those like the system Python and offer to set up the project first. Needs
      the owner's nod: `install.test.ts:54` asserts the failing behaviour. Size S.
- [ ] **19. "Create a .venv first" is a dead end without uv** (read). Where:
      `src/env/Metamorphosis.tsx:44`, `src/env/venv.ts:36`. Fix: fall back to
      `python -m venv`; plain wording. Size M.
- [~] **20. A file named `random.py` gets a wrong card or none** (reproduced).
  Where: `src/errors/librarySyntax.ts:168-203`. Fix: a "your file hides the
  real module" card. Size M.
- [p] **21. A misspelled submodule is "not installed", with an Install button
  that loops** (reproduced). `sklearn.cross_validation`, `matplotlib.pylot`.
  Where: `src/errors/library.ts:27-70`. Size S.
- [x] **22. Tabs slide under Run and the active tab is not kept in view**
      (seen). With more tabs than fit, the open file's tab is invisible. Where:
      `src/ui/Tabs.tsx`, `src/ui/TopBar.css`. Fix: scroll the active tab into
      view; fade at the clipped edge. Size S.
- [~] **23. Check goes red for files the program creates or guards**
  (reproduced). `open("scores.txt","w")` then read; `try/except
FileNotFoundError`; `os.path.exists`. Where: `src/check/paths.ts:58-64`,
  `src/check/pathScan.ts:209-291`. Size M.
- [p] **24. Check's Tests item goes red when pytest is missing** (reproduced).
  `-t .` breaks unittest discovery for a normal `tests/` folder. Where:
  `src/check/tests.ts:69-72`. Size S.
- [~] **25. Typing a font size gives the wrong number** (read). "14" becomes
  40 because each keystroke is clamped. Where:
  `src/ui/settings/AppearancePane.tsx:75-92`, `EditorPane.tsx:109-120`. Size S.
- [~] **26. Every extra-argument error is explained as a forgotten `self`**
  (reproduced). Where: `src/errors/libraryValues.ts:107-129`. Size S.
- [~] **27. Common first-month errors with no card** (reproduced), most common
  first: `'str' object cannot be interpreted as an integer`; `'X' object is
not callable`; `list indices must be integers`; `'int' object is not
subscriptable / iterable`; `can only concatenate list`; unexpected keyword
  argument; `unhashable type`; unpacking count mismatch; `cannot import name`;
  "truth value of a Series is ambiguous"; `UnicodeDecodeError`; "Input X
  contains NaN"; missing optional dependency; `KeyboardInterrupt`; empty-list
  errors; "x not in list"; file-mode errors. Where: `src/errors/library*.ts`.
  Size M.
- [~] **28. Card regexes that miss real messages** (reproduced). `'<' not
supported between 'int' and 'str'`; `int()` when the text contains an
  apostrophe; numpy 2 `np.str_('a')`; `KeyError: ''`; current torch dtype
  texts; numpy 2 `matmul`. The tour's advertised shape error shows no card.
  Where: `src/errors/libraryValues.ts:19-65`, `libraryMl.ts:149-163`,
  `shapes.ts:67`. Size S.
- [~] **29. Syntax card misfires and gaps** (reproduced). `5 = x` is called a
  missing `==`; `else if` is called a missing colon; unmatched brackets,
  `return` outside a function and `def f:` fall to a vague fallback that says
  "runtime error". Where: `src/errors/librarySyntax.ts:22-141`. Size S.
- [x] **30. Card wording that fails a first-timer** (seen + reproduced).
      missing-module ("interpreter", "install from a terminal: uv add numppy");
      FileNotFound ("leading /", "project root"); `list.add` card talks about
      DataFrames and tensors instead of `append`; "A int has no"; IndexError
      "loop bound"; KeyError titles garbled for pandas (`['height'] not in
index`); `int('12.5')`; EOF card says "stdin row"; `name = Sam` only says
      "Python suggests 'sum'"; saving into a missing folder says "could not find
      the file". Where: `src/errors/library.ts`, `libraryFiles.ts`,
      `librarySyntax.ts`, `libraryValues.ts`. Size M.
- [x] **31. The Install button is one long yellow line of command text**
      (seen). Where: `src/errors/fixes.ts:100`. Fix: "Install pandas" on the
      button, the command in small text under it. Size S.
- [p] **32. Unsaved-changes prompts only offer to throw work away; Quit does
  not ask while a program runs** (read). Where: `src/app/state.ts:106-112`,
  `src/app/window.ts:17-34`. Fix, step 1: clear wording and button names, ask
  when a program is running. Step 2 (M): Save / Don't save / Cancel. Size S+M.
- [~] **33. Error toasts vanish after 7 s and show raw system errors** (read).
  Where: `src/app/toast.ts:21`, `src/app/commands.ts:56`, `src/app/state.ts:81`,
  `src/editor/documents.ts:68, 243`. Size S.
- [~] **34. Run with nothing to run gives no reason** (seen). Run looks
  enabled on the start page and does nothing; on a non-`.py` file it is
  disabled with the tooltip "Run this file". Where: `src/ui/TopBar.tsx:103-107`.
  Size S.
- [ ] **35. Opening a project keeps the previous project's tabs** (seen).
      Seventeen tabs from one folder showed inside another. Where:
      `src/app/state.ts:48-51`. Size S.
- [ ] **36. A file opened from another folder runs with the old project's
      Python** (seen). `first_model.py` beside its own `.venv` reported "pandas
      isn't installed". Where: `src/app/window.ts`, `src/env/store.ts`. Size M.
- [ ] **37. Double-clicking a `.py` file, or Open With, does nothing when
      SPAWN is running** (seen, macOS). Where: `src-tauri/src/lib.rs` (no handler
      for the system's open-file event). Size M.
- [~] **38. The first "run" button a learner sees gives NameError** (seen).
  Lines above the first `# %%` (the imports) have no run button. Where:
  `src/editor/cells.ts`. Fix: treat the top section as a cell. Size S.
- [ ] **39. Shift+Enter runs the whole file in the console when it has no
      `# %%` lines**, and runs prose in `.txt` files (read). Where:
      `src/editor/cellDecorations.ts:128-134`. Owner's call. Size S.
- [ ] **40. Pasted tabs and non-breaking spaces are invisible** (read). The
      top cause of beginner IndentationErrors. Where:
      `src/editor/createEditor.ts:39-70`. Fix: convert on paste in `.py` files;
      mark what remains. Size M.
- [~] **41. Red underlines stay after code help stops or is turned off**
  (read). Where: `src/lsp/server.ts:89-142`. Size S.
- [ ] **42. "Essential" problems put red underlines on code that runs**
      (read). Where: `src/lsp/diagnostics.ts:14-43`. Fix: keep real errors red,
      show the rest as warnings. Size S.
- [ ] **43. Non-Python files get Python completion, indenting and cells**
      (read). Typing "name" then Enter in `notes.txt` writes `NameError`. Where:
      `src/editor/createEditor.ts:39-70`. Size M.
- [ ] **44. Inline values show the final value on every earlier line** (read).
      `total = 0  → 45`. Where: `src/editor/inlineValues/store.ts:62-76`. Size S.
- [~] **45. A syntax error in a console cell points at the wrong line and
  into Python's own `ast.py`** (reproduced). Where:
  `src-tauri/src/pool/pool.py:988-990, 1015-1021`. Size S.
- [ ] **46. Per-project settings may never be saved on Linux and macOS**
      (read). The file scope does not cover dot-folders, so
      `.spawn/project.json` is refused. Where:
      `src-tauri/capabilities/default.json:27-37`. Needs the owner's nod: it
      changes what the file permission covers. Size S.
- [ ] **47. No "Save as"** (read). A file whose folder vanished can never be
      saved. Where: `src/app/appCommands.ts:112-121`. Size M.
- [~] **48. The Theme submenu runs off the bottom of the window** (read).
  About eleven themes and "Reload themes" are unreachable at the default
  size. Where: `src/app/appMenus.ts:39-57`, `src/ui/MenuBar.css:67-71`. Size S.
- [p] **49. Dialogs: Escape can stop working, focus is not returned, F5 and
  Ctrl+W fire behind them** (read). Where: `src/ui/Dialog.tsx:47-56`,
  `SettingsDialog.tsx:52-60`, `src/app/keybindings.ts:150-166`. Size M.
- [~] **50. Metrics tab says "No metrics yet" under a badge of 1; a failed
  run says "45% · done"** (read). Where: `src/output/RunPanel.tsx:175,
265-294`. Size S.
- [~] **51. Training notes fire on programs with no model** (read).
  `errors: 0` ten times says the model may not be training. Where:
  `src/spawn/health.ts:58-90`. Size S.
- [ ] **52. Textbook training prints are misread** (read). `Train Loss: 0.52 |
Val Loss: 0.61`, `Epoch [1/10], Step [100/600]`, `Accuracy: 92.5%`. Where:
      `src/spawn/metrics.ts:92-141`. Size M.
- [~] **53. Console start failures use internal words and leave a process
  behind** (read). "the pool never connected". Where:
  `src-tauri/src/pool/mod.rs:135-153`, `src/pool/live.ts:130-153`. Size S.
- [ ] **54. Output is not cleared between runs by default** (seen). An old
      error stays above the new run. Where: `src/app/settings.ts:62`. Owner's
      call: changing the default changes daily behaviour.
- [ ] **55. New file opens a Save dialog in an unrelated folder** (seen). It
      defaulted to the last project. Also the file's folder becomes the project,
      even Documents or Desktop. Where: `src/app/appCommands.ts:42-61`. Owner's
      call on the second half. Size S.
- [ ] **56. macOS menu bar is nearly empty** (seen). File has only "Close
      Tab"; no New, Open, Save, Run or Help. Where: `src-tauri/src/menu.rs`.
      Size M.
- [~] **57. Ctrl+D in the answer box closes input for good**, including the
  console's (read). Leftover typed text survives into the next run. Where:
  `src/output/StdinRow.tsx:17, 44-47`. Size S.
- [ ] **58. Choosing a Python: unknown terms and hidden failures** (read).
      "No Python found. Install uv or create a .venv"; Browse saves a bad path
      and hides the error; badges "uv-managed", "PATH". No conda Pythons are
      found; two environments on one base Python merge into one. Where:
      `src/env/Metamorphosis.tsx`, `src/env/store.ts`,
      `src-tauri/src/env/discover.rs:47-129`. Size M.

## Tier 3: wording and consistency

- [x] **59. Run messages use jargon** (seen). "Ended with an error after 0.0s
      (exit code 1)", "exit 1" in the header, first line "run x.py ·
      /full/path/python · in /full/folder", header "python3.12 -u r_slow.py",
      "stdin closed (EOF)", "killed by signal 9", "No Python interpreter
      selected". Where: `src/spawn/controller.ts:92-282`,
      `src/output/OutputPanel.tsx:101-162`. Size S.
- [~] **60. Status bar is the densest jargon in the app** (seen). "Console
  off", "pyright: ready", "no torch", "mem 14/24 GB", "uv", "run failed".
  Where: `src/ui/StatusBar.tsx:74-236`. Size S.
- [~] **61. One panel, five names; one list, five names** (read). Results /
  Output / console / output panel / run panel; Files / file list / sidebar /
  Project / project tree. "Console" also means the Interactive Console.
  Where: `src/output/OutputPanel.tsx`, `src/spawn/commands.ts:66-119`,
  `src/app/viewCommands.ts`, `src/ui/Sidebar.tsx`. Fix: "Results" for the
  panel, "Output" and "Metrics" for its tabs, "Files" for the list. Size S.
- [~] **62. Shortcut text that is wrong or raw** (read). Literal "Mod-=" in
  Settings; "Ctrl+Shift+V" on a Mac; F1 list omits disabled commands; "Run
  File (alternate key)" in the palette; "Toggle fold" key wrong. Where:
  `src/ui/settings/AppearancePane.tsx:107`, `src/ui/Sidebar.tsx:17`,
  `src/pool/status.ts:18`, `src/app/helpDialogs.tsx:16-25`. Size S.
- [~] **63. Settings labels a beginner cannot read** (read). "UI font",
  "Trim trailing whitespace", "Insert a final newline", "Working directory",
  "Language intelligence", "pyright-langserver path". Where:
  `src/ui/settings/*.tsx`. Size S.
- [ ] **64. Code-help messages name pyright and uv with no explanation**
      (read). Where: `src/lsp/MissingBanner.tsx:26-35`, `src/lsp/server.ts:81,
136`. Size S.
- [~] **65. Check panel uses a second, weaker vocabulary** (reproduced).
  NameError hint blames the console for a typo; "Still running after 0
  minutes". Where: `src/check/freshRun.ts:15-131`. Fix: reuse the error
  cards' titles. Size S.
- [p] **66. Other strings** (read): file-open errors ("binary file", "not
  UTF-8"); Word viewer raw converter errors; nudges that say what but not
  what to do; run comparison "improved 50%"; "eta", "it/s"; About says "A
  Python IDE for machine learning work"; empty editor says "Pick one from the
  project" while Files is hidden. Where: `src/editor/textFormat.ts:30-39`,
  `src/viewer/DocxView.tsx:139-152`, `src/nudges/rules.ts:60-97`,
  `src/spawn/compare.ts:148-258`, `src/output/chart.ts:55-64`,
  `src/app/helpDialogs.tsx:67`, `src/editor/Editor.tsx:118`. Size M.
- [~] **67. Examples** (reproduced: all nine run on 3.9). `08` introduces
  `import random`, `randint` and `!=` with no comment; `04` uses `<`
  unexplained; `03` says "the highlighted line in the results". Tour README
  uses fish-shell syntax (`; and`) and lists a file that is not copied.
  Where: `examples/beginner/*.py`, `examples/tour/README.md:7-23`. Size S.
- [x] **68. Page title is the template's** (seen). "Tauri + Solid + Typescript
      App"; missing icon file. Where: `index.html:7-12`. Size S.

## Tier 4: visual and interaction polish

- [ ] **69. Results header buttons differ in height** (seen). "⋯" is 28×28,
      its neighbours 28×21. Where: `src/output/OutputPanel.css:293-299`. Size S.
- [p] **70. A stray "›" rail duplicates the Files button** (seen), and Files
  can open the Variables tab. Where: `src/app/App.tsx:172-193`,
  `src/ui/TopBar.tsx:84-95`. Size S.
- [ ] **71. Accent line with a gap on the Files divider after launch** (seen).
      Where: `src/ui/Splitter.css`. Size S.
- [ ] **72. After a failed run the card's button can sit below the fold**
      (seen). Where: `src/output/OutputConsole.tsx`. Size S.
- [~] **73. Hint text is drawn in the faintest colour** (computed: 2.0 to
  2.9:1). Where: `src/ui/SettingsDialog.css:152-156`, `src/app/Welcome.css:47,
106, 139`. Fix: use the muted text token. Size S.
- [ ] **74. Focus ring invisible on Run and other accent buttons; no
      reduced-motion rule outside the character** (read). Where:
      `src/styles/base.css:45-50`. Size S.
- [~] **75. Arrow keys scroll the selection out of view in the command
  palette and Go to file** (read). Where: `src/ui/CommandPalette.tsx:58-66`,
  `src/ui/QuickOpen.tsx:65-73`. Size S.
- [~] **76. "Results taller / shorter / maximize" do nothing side by side**
  (read). Where: `src/app/layout.ts:87-97`. Size S.
- [~] **77. A saved panel size can leave the editor with no height** (read).
  Where: `src/app/App.css:14-19, 67-72`. Size S.
- [ ] **78. Confusion-matrix numbers are invisible on light themes** (read).
      Where: `src/output/rich/MatrixBlock.tsx:50-56`. Size S.
- [~] **79. Copy and Save notes break an open question line** (read). Where:
  `src/output/outputActions.ts:9, 22`. Fix: use a toast. Size S.
- [ ] **80. Table sorting covers only loaded rows; loading can stop silently**
      (read). Where: `src/output/rich/TableBlock.tsx:37-108`. Size S.
- [ ] **81. Smaller items** (read): tab close button has no tooltip; no
      Backspace-delete in Files on Mac laptops; case-only rename fails on macOS;
      invalid file name fails silently; broken user theme fails silently;
      variables cannot be shown with a single file; recent list shows long
      absolute paths; code-help popups use library colours; theme contrast for
      faint text in Pond and Lily. Where: `src/ui/Tabs.tsx:96`,
      `src/brood/FileTree.tsx:142`, `src/ipc/fs.ts:98`, `src/brood/ops.ts:67`,
      `src/theme/store.ts:137`, `src/theme/codemirror.ts:146`. Size S each.
- [ ] **82. Hard-coded sizes** (read). No literal colours in stylesheets
      except chart fallbacks (`src/output/rich/ArrayBlock.tsx:15`,
      `MatrixBlock.tsx:27`); pixel literals in `Splitter.css`, `rich.css`,
      `LossChart.tsx` (axis labels assume a 6.8 px glyph, so a larger font
      clips). Size M.

## Tier 5: performance

- [~] **83. One line with no newline grows without limit** (read). `print(".",
end="")` forever. Where: `src/spawn/output.ts:251-268`. Fix with entry 1.
  Size S.
- [ ] **84. Find in files reads every file, including multi-GB data** (read).
      Where: `src/ui/FindInFiles.tsx:73-91`. Size S.
- [ ] **85. Per-keystroke whole-document work** (read): dirty check
      stringifies the document (`src/editor/documents.ts:88`); cells re-parsed
      twice per update, including cursor moves (`cellDecorations.ts:59, 117`);
      every keydown evaluates every command (`src/app/keybindings.ts:151-166`);
      session saved on every divider pixel (`src/app/clutch.ts:120-141`). Size S
      each.
- [p] **86. Output list** (read): a memo per row, all re-run at the line cap
  (`src/output/OutputLines.tsx:31-43`); chart colours read computed style on
  every use. Size M.
- [ ] **87. The Word converter is loaded at startup** (read). About 400 KB.
      Where: `src/viewer/docx.ts:8`. Size S.
- [ ] **88. Console memory** (read): displayed tables keep up to 20
      DataFrames alive; some displays have no size limit; the chart theme is
      re-applied on every cell, undoing the student's own style. Where:
      `src-tauri/src/pool/pool.py:139-163, 258-335`. Size S to M.

## Tier 6: code health

- [ ] **89. Critical paths with no tests** (read): `child::run`,
      `pool::serve`; controller finish, stdin and failure paths; results tab
      rules; delete, rename, close-with-unsaved, quit guard; environment
      creation; save transforms; error cards against real interpreter output
      (the captured messages from this audit can seed fixtures).
- [ ] **90. Dead code** (read): `MenuBar` default export and its CSS;
      `hoverInspection` and friends in `src/editor/hover.ts:175-202`; `lspLog`,
      `LOG_CAP`; `clearRuns`; `setSpawnStatus` export; `samples.ts`; unused CSS
      (`.is-primary`, `.is-stop`, `.sp-dialog-kv`, `.sp-chart__swatch`); unused
      icons; `mpl_configured`.
- [ ] **91. Duplication with drift** (read): "loss-like" regex in four places;
      `.pyw?` test in six; list navigation in three components; poisoned-mutex
      helper three times; `PLAIN_WORDS` beside the error library.
- [ ] **92. Layering** (read): `src/ipc` is documented as the only importer of
      `@tauri-apps/*`; six other files import it.

## Tier 7: documentation

- [~] **93. README and guide describe the old layout and a release that does
  not exist** (read). Install section points at downloads; "panel under the
  editor", "stdin row", "sidebar", "Menus: File, Edit, Run…"; "Three themes
  ship"; keep-runs limit; no mention of the start page, examples, top bar,
  movable results, the character, Omarchy theme, hidden title bar, the
  security policy or the signature setting. Where: `README.md`,
  `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/THEMES.md`,
  `docs/ROADMAP.md`, `CONTRIBUTING.md`.

---

## Decisions for the owner

1. **Clear the results on each Run by default?** (entry 54)
2. **Stop treating Homebrew and uv-managed Pythons as installable** (entry
   18): requires changing a test that asserts today's failing behaviour.
3. **Let the file permission cover dot-folders** (entry 46) so per-project
   settings save. It makes the existing "any path" rule mean what it says.
4. **Should a lone file make its folder the project?** (entry 55)
5. **Should Shift+Enter do nothing in a file with no `# %%` lines?** (entry 39)
6. **Should opening a project close the previous project's tabs?** (entry 35)
7. **May two existing tests change?** `src/check/tests.test.ts:56` asserts the
   `-t .` argument that stops unittest finding tests (entry 24), and
   `src/errors/match.test.ts:62` asserts an Install button for a missing part
   of an installed package (entry 21).

## Later (out of scope for this pass)

- Step through your code; error shown on its line in the editor.
- Release and AUR package; code signing; single-instance guard (needs a new
  dependency), which would also fix two windows overwriting each other's
  saved state.
- Markdown and PDF viewing.
- Stop that lets cleanup code run.
- Rename across files and Go to definition into other files.
- Detecting a file's own indent width.

## Could not verify

- **Windows:** nothing was run there. Check: tracebacks with backslash paths,
  Stop, `python -m venv` layout, Store Python detection, F5 / Ctrl+R reloading
  the page and discarding edits.
- **Linux:** not run in this pass. Check: `webbrowser.open` leaving Run stuck
  (entry 5), `import turtle` without `tk`, NVIDIA blank window, dot-folder
  permissions (entry 46).
- **AeroSpace folder picker drifting off screen:** not reproduced.
- **CUDA and MPS error cards:** no such hardware errors could be produced.
- **Not exercised by hand in this pass:** the ☰ menu and Close project
  (background control cannot open the menu), Settings panes, Check, the nine
  examples inside the app, the table viewer, array inspector and charts in
  the console, compare runs, dataset checks, light themes, very small
  windows.
- **Suspected, unconfirmed:** prints and charts arriving out of order in the
  console; macOS Dock Quit skipping the unsaved-changes prompt; the same file
  open under two spellings of its path; the Python chosen for one folder
  changing between launches.
