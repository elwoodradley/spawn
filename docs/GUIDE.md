# SPAWN: what it is, who it is for, and how to use it

_Status: 0.1, not yet released (December 2026). There is no download; SPAWN
is built from source. Everything below is built unless marked "not yet"._

## What SPAWN is

SPAWN is a small Python editor for people learning Python, data science and
machine learning. It is a native desktop app (Tauri: a thin Rust host and a
web frontend). The installed Mac app is under 6 MB. The editor is CodeMirror 6. The whole interface is themed from
JSON token files, down to the plot colours.

What makes it different from a general Python editor is what happens when you
run code:

- **Run.** Press F5 (or the Run button) and the file runs in a fresh Python
  with its output streaming into the results panel beside the code. Programs
  that call `input()` work: the question appears in the results with a box to
  type your answer. Traceback lines in your own files are clickable. You never
  leave the window for a terminal.
- **The Interactive Console.** A Python that stays open and remembers your
  variables. Shift+Enter runs the `# %%` cell under the cursor in it, so you
  load a dataset once and try things on it. Plain `.py` files, no notebook
  format, nothing to install in your environment.
- **The console shows values by what they are.** In the Interactive Console, a
  bare value at the end of a cell is drawn by its type, with no plot code:
  matplotlib figures inline, pandas and polars DataFrames as scrollable
  tables, numpy and torch arrays as cards with stats and a heatmap, a dict of
  metrics as a table. A confusion matrix or a grid of images is one click
  away when SPAWN cannot be sure that is what the array is. Under Run (F5) a
  DataFrame prints as text, the way Python prints it; charts from
  `plt.show()` appear under both.
- **The Metrics tab.** While a training script prints `loss: 0.23`, `epoch 3/10`
  or a tqdm bar, SPAWN draws live curves, pairs `loss` with `val_loss` on one
  chart with the gap shaded, tracks rate and ETA, and keeps the last few runs
  of the project (five unless you change it) to overlay and compare.
- **Environment awareness.** The status bar always shows the interpreter,
  Python version, numpy and torch versions, the torch device (cuda / mps /
  cpu), GPU memory and system memory.
- **Handouts.** A `.docx` opens as a readable tab, and **Pin Handout** keeps
  it on the left of your code while you edit and run, so an assignment's
  instructions and pseudocode stay in view.

## Run and the Interactive Console are two different things

This is the one idea worth learning before you run anything.

|                               | Run (F5)                              | The Interactive Console (Shift+Enter)     |
| ----------------------------- | ------------------------------------- | ----------------------------------------- |
| What runs                     | The whole file, from the top          | One `# %%` cell, a selection, or the file |
| Which Python                  | A fresh one every time                | One that stays open until you restart it  |
| Variables from last time      | Gone. Each run starts with nothing    | Still there                               |
| A DataFrame as the last value | Not shown. `print(df)` prints text    | A scrollable table                        |
| Values beside the code        | No                                    | Yes                                       |
| Good for                      | Checking the program works on its own | Loading data once and trying things on it |

The difference matters when something works in the console and then fails
under Run. The console may still hold a variable from a cell you ran earlier,
or from a line you have since deleted. Run does not have it. Run, and Check
(F6), show what your teacher will see: the file as it is, in a Python that
remembers nothing.

**Every result says which of the two it came from.** In the Output tab, each
block of results starts with one line:

| You did this                           | The first line of the results reads                                |
| -------------------------------------- | ------------------------------------------------------------------ |
| Run (F5)                               | `Run · fresh Python · train.py`                                    |
| Ran a cell (Shift+Enter)               | `Cell · lines 12 to 20 · the console remembers variables`          |
| Ran a selection or one line            | `Selection · line 14 · the console remembers variables`            |
| Ran the whole file in the console      | `File in the console · train.py · the console remembers variables` |
| The first thing after a console starts | the line above, then `Console started. It has no variables yet.`   |

The line has three parts: what ran, where, and what that means for your
variables.

- **fresh Python** means a new Python process. Nothing from earlier runs or
  from the console exists in it.
- **the console remembers variables** means variables from every cell you
  have run since the console started are still there, including ones whose
  code you have since changed or deleted.

Hover the line to read the same explanation in the app. Section 4 describes
what SPAWN shows when the code behind a console result has changed, and the
commands that empty the console.

## Who it is for

- **Students in ML and AI courses.** Assignments arrive as a `.docx` and a
  starter `.py`. You pin the handout beside the code, write the code, run it
  with F5, and see the loss curve without writing a line of matplotlib; the
  Interactive Console shows a DataFrame as a table. `input()`-driven programs from
  introductory courses work too.
- **Practitioners iterating on models.** Load data once into the Interactive
  Console, run cells as you change the model, watch train and val diverge in
  the Metrics tab,
  and compare the last few runs on one chart.
- **People who care how their tools look.** Themes are data files; every
  colour, font, spacing and radius is a token, and the editor, chrome, output
  and plots change together. 22 ship, plus an Omarchy theme that follows the
  system theme on Omarchy.

It is not trying to be VS Code. There is no debugger yet: one is proposed
(see [ROADMAP.md](ROADMAP.md)) and not built.

## Install

There is no download yet. The only way to install SPAWN today is to build it
from source. You need Rust (installed with [rustup](https://rustup.rs)) and
[Node](https://nodejs.org) 22 or newer to build it, and Python 3.9 or newer
to run your programs. SPAWN does not include Python. [uv](https://docs.astral.sh/uv/)
is recommended: with it SPAWN can create a project environment for you.

### Omarchy and Arch Linux

Install the build packages and pick the stable Rust toolchain:

```
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool rustup
rustup default stable
```

Then get the code and build it:

```
git clone https://github.com/elwoodradley/spawn
cd spawn
npm install && npm run install:linux
```

That builds SPAWN and puts it in your app launcher with its icon. No root is
needed. Remove it with `bash scripts/install-linux.sh --uninstall`.

On Omarchy SPAWN starts in a theme named Omarchy that follows the system
theme, and on tiling window managers (Hyprland, Sway, niri, river) it hides
its title bar. `SPAWN_TITLEBAR=1 spawn` keeps the title bar.

### macOS

Install the Xcode command line tools (`xcode-select --install`), rustup and
Node. Then:

```
git clone https://github.com/elwoodradley/spawn
cd spawn
npm install
npm run tauri build
```

The app is at `src-tauri/target/release/bundle/macos/SPAWN.app`. Drag it to
Applications.

Other Linux systems and Windows are covered in the
[README](../README.md#install).

## First launch

### The start page

The start page has three buttons at the top:

- **New file** asks where to save the file and what to call it, then opens it
  empty. The folder you save it in becomes the project, unless that folder is
  your home folder, Documents, Desktop or Downloads: make a folder for your
  code if you want Files to show its neighbours. Opening a different project
  closes the saved tabs of the one before.
- **Open a file** lets you choose a Python file or Word handout directly.
- **Open a project** opens a folder of your own code.

Under them, the heading **Try an example** has two more:

- **Python basics** ("Nine short programs, from Hello onwards") opens
  `01_hello.py`.
- **My first model** ("Five exercises: look at a small table, fix it, train a
  model on it") opens `1_count_empty_cells.py`.

Whichever you choose, SPAWN copies all of its examples to
`Documents/SPAWN Examples`, opens that folder as the project and shows the
first file of the set you chose. They are your copies: change them, break
them, run them. Choosing an example again brings back a file you deleted and
never overwrites a file that is still there. [Try it](#try-it) lists every
file.

Under the examples, **Continue** lists the files and projects you had open
recently.
You can also drop a file or a folder onto the window. Everything you had open
comes back next time.

### Finding your way around

- **The top bar.** The ☰ button at the top left holds every menu (File, Edit,
  Run, Console, View, Help) and "Search all commands" (Ctrl+Shift+P).
  **Files** shows or hides the list of files in the project. The open files
  are tabs. **Run** starts the program and turns into **Stop** while it runs.
  **Check** checks the file before you hand it in.
- **The results.** What your program prints appears in the results, beside the
  code in a wide window and below it in a narrow one. The buttons at the right
  of the results header move the results beside or below the code, or hide
  them. Ctrl+J shows them again. The results have three tabs: Output, Metrics
  and Check.
- **The face.** The small face in the results header shows what your program
  is doing: idle, running, finished, or ended with an error. Settings ›
  Appearance › "Show the SPAWN character" replaces it with a plain dot.
- **The status bar** along the bottom shows whether a program is running,
  which Python is in use, whether code help is on, and where the cursor is:
  `Ln 12, Col 5 · 83 chars` means line 12, column 5, on a line that is 83
  characters long.

### Things worth knowing on day one

- **Saving.** A dot (●) beside a file's name means it has changes that are not
  saved yet. Ctrl+S saves. Pressing Run saves every open file first. Autosave
  is off until you turn it on in Settings › Editor. "Save as…" (Ctrl+Shift+S) saves the file under another name and carries on with the new one.
- **Stopping a program.** A program that never ends (a loop that never
  finishes, for example) is stopped with the Stop button or Shift+F5.
- **Answering a question.** When the program calls `input()`, a box appears
  beside the question. Type the answer and press Enter.
- **Indentation.** Python groups lines by how far they are indented. Tab
  indents by four spaces and Shift+Tab takes them away. Code pasted from a web
  page or a chat can contain tab characters, which look the same as spaces
  but are not; if Python reports mixed tabs and spaces, delete the
  indentation on those lines and press Tab again.
- **Deleting.** Delete in Files moves the file or folder to the Trash, and you
  can get it back from there. SPAWN asks first. Where SPAWN cannot use the
  Trash (on Windows for now, or on Linux without the `gio` tool) it says so
  and asks a second time before deleting for good.
- **Which files open.** Text files open in the editor: `.py`, `.txt`, `.csv`,
  `.json`, `.md` and so on, as long as they are UTF-8 text and under 50 MB. A
  Word `.docx` opens as a read-only tab. Excel files, PDFs and other files
  that are not text do not open, and a message says why. Your program can
  still read them.
- **Leaving the editor with the keyboard.** Tab indents inside the code, so to
  move to the next button press Escape, then Tab.

## The workflow

### 1. Open a project

☰ › File › Open project… (Ctrl+Shift+O), or drag the folder onto the window.
Press **Files** in the top bar (Ctrl+B) to show the list of files. Right-click
a file or folder for new file, new folder, rename, delete, copy path, or "Run
File". Ctrl+P opens any file by fuzzy name; Ctrl+Shift+F searches inside
files. ☰ › File › Close project goes back to the start page.

**Delete moves to the Trash.** The prompt offers "Move to Trash" or "Keep".
On macOS the file goes into your Trash folder; open the Trash in Finder and
drag it back out (Finder's "Put Back" is not available for it). On Linux
SPAWN uses the `gio trash` tool that GTK desktops have. If the Trash cannot
be used (Windows for now, a Linux system without `gio`, a file on another
disk on macOS), a second prompt says why and offers "Delete for good" or
"Keep". Deleting for good cannot be undone. If a file you delete has unsaved
changes, the prompt says they will be lost; the Trash holds the last saved
version.

**Find in files skips large files.** A file over 2 MB is treated as data and
is not searched. The line under the search box says how many were skipped.

**A file that is not part of the project.** If you open a file from another
folder while a project is open, a notice above the editor says the file is
not part of the project and names the Python it will run with: the
project's. If that folder has its own environment, press **Open its folder
as the project** and SPAWN switches to it.

SPAWN keeps a file's line endings (Windows CRLF stays CRLF) and its byte-order
mark. A file changed by another program reloads when you come back to SPAWN;
if you had unsaved edits in it, a warning says so and saving replaces the
version on disk. Binary files, files that are not UTF-8, and files over 50 MB
are not opened as text; a message says why.

### 2. Pick an interpreter

The status bar shows the current Python. Click it for **Select Python
Interpreter**. SPAWN looks in this order and offers everything it finds, best
first: the project's own `.venv` (or `venv`, `.env`); the Python uv resolves
for the project from `requires-python` in `pyproject.toml`; interpreters uv
manages; Homebrew and pyenv installs; and finally whatever is on PATH. The
operating system's own Python (`/usr/bin/python3`, Apple's 3.9 on a Mac) is
listed last, labelled **system**, and chosen only when nothing else exists,
with a warning in the status bar, because projects almost never want it.
On Windows, Python from python.org is found even if "Add to PATH" was left
unticked during install, and so are pyenv-win installs. Conda and Anaconda
environments are not searched yet; pick one with "Browse for a Python…"
(on a Mac, "Choose a project or Python environment…").

If the project has no environment, the picker offers **Create an environment
for this project**. An environment is a folder (`.venv`) inside the project
where packages such as numpy are installed. It runs `uv venv`, or
`python -m venv .venv` when uv is not installed. With uv and a
`pyproject.toml` there is also **Create it and install this project's
packages** (`uv sync`). SPAWN only installs packages into a project's own
environment, never into a Python the whole computer shares (the system's,
Homebrew's or one managed by uv); the error card offers **Set up this project
first** there. The exact command is in the button's
tooltip; nothing runs until you click. "Browse for a Python…" lets you point
at any interpreter; the choice is remembered per project. On a Mac it is
**Choose a project or Python environment…**. Select a project folder to
use its hidden `.venv`. SPAWN looks for `.venv`, then `venv`, then `.env`.
To pick a specific environment, choose its own folder (a Python virtual
environment or Conda environment) or its `bin` folder. Inside `bin`, SPAWN
looks for `python` before `python3`. Choosing the folder keeps the environment’s
packages available even when its Python is a link. If a previous version
saved the system Python by mistake, choose the folder again. SPAWN checks
that the selected Python starts before saving a new browsing choice.

The bar also shows
numpy and torch versions and the torch device once the interpreter is probed.

### 3. Run a file (fresh process)

F5 or the Run button in the top bar runs the active `.py` file from the file's
own folder, in a fresh Python that knows nothing about earlier runs or the
Interactive Console. Every open file is saved first. If you turn that off
(Settings › Run › "Save all files before running") and the file has unsaved
changes, Python runs the last saved version, and a line in the output says
so. Output streams into
the **Output** tab of the results: what the program prints in the normal
colour, its error stream in amber, tracebacks in the error colour. Traceback
lines that point into your own files are links that jump to the line; lines
inside libraries are not links. Carriage-return progress bars redraw in place.
Shift+F5 or the Stop button stops the program.

The first line of a run reads `Run · fresh Python · train.py`, with your
file's name. Hover that line to read what "fresh Python" means. Hover the file
name in the results header for the exact command, the folder it ran in and
the exit code. The header also shows the elapsed time. When the program ends,
a last line says whether it finished, was stopped, or ended with an error. A
program that prints nothing gets a line saying so and suggesting `print(...)`.

**Answering `input()`.** When the program waits for an answer, a box appears
beside the question and takes the keyboard, so you can type the answer
straight after pressing Run. Press Enter to send it. Ctrl+I jumps to the box
from anywhere. When the run ends the keyboard goes back to the code. Ctrl+D
on an empty answer line means "no more input" (end-of-file); it works only
for a program started with Run.

**Long and endless output.** Output is paced, so a program that prints for
ever does not freeze SPAWN: it is slowed down, and you press Stop. Only the
last 10,000 lines are kept, and the results say so. A line with no line break
continues on a new row after 20,000 characters.

**Each run starts with empty output.** To keep earlier runs above the new
one, turn off Settings › Run › "Clear the output on each run". The Clear
button (the bin icon in the results header) empties the output at any time.

**Which tab shows.** Pressing Run shows the Output tab if Check was showing.
SPAWN switches to Metrics by itself only when the run looks like training (a
name such as loss or accuracy, a tqdm bar, or epoch progress), and comes back
to Output when the program asks a question or fails.

**Charts.** When a program started with Run calls `plt.show()` (matplotlib or
seaborn), the chart appears in the Output tab, between the lines printed
before and after it, drawn on the theme's colours. No separate window opens
and the program carries on. A run that shows a chart stays on the Output tab
even when it also prints training numbers; those are one click away in
Metrics. Tables, the array inspector and values beside the code are
Interactive Console features (section 4). Check draws charts without showing
them.

The ⋯ button in the results header, or a right-click on the output, has find,
copy all, save to a file, wrap long lines, a time beside each line, and
clear. Copy and save confirm with a small notice.

**Working directory.** A run starts in the file's own folder, the same as
typing `python tester.py` in that folder, so `open("puzzles/easy_1.txt")`
finds a file next to the script. The folder is in the tooltip of the file
name in the results header. Settings › Run › "Folder the program runs in"
switches the default to the project folder, and a
per-project override is saved to `<project>/.spawn/project.json`. F5 and the
Interactive Console (cells, selections, files) always use the same rule, and
the console also puts the file's folder first on the import path, so
`import helper` beside the file works both ways.

### 3b. Check before submitting

Before you hand a program in, press **F6** (or ☰ › Run › Check Before
Submitting, or the **Check** button in the top bar). SPAWN checks the
current file the way a grader will see it and shows a checklist in the
**Check** tab: green passed, red failed, yellow worth a look, grey skipped.

- **Runs from a fresh start.** The whole file runs in a new Python process
  with nothing left over from the Interactive Console, so a variable that
  only existed there shows up as a `NameError` here. A traceback becomes a
  plain-words line with a button that goes to the line; the program's output
  is shown with it. The program gets no keyboard: if it calls `input()` the check
  says so and asks you to run it yourself with F5. A program still running
  after two minutes is stopped and reported (Settings › Run changes the
  limit).
- **Python version.** Compared with `requires-python` in `pyproject.toml`,
  a `.python-version` file, or `pythonVersion` in `.spawn/project.json`.
  A mismatch names both versions and comes with a button that opens Select
  Python Interpreter. Skipped when the project states no expectation.
- **File paths.** Every file the program opens by name (`open`, `Path`,
  `pd.read_csv`, `np.load`, `torch.load`, `Image.open`, …) is looked up from
  the folder the program runs in. A file that exists from the project root
  but not from the working directory (or the other way round) is the classic
  "works for me" bug and is red; an absolute path like `/home/me/data.csv`
  only works on your machine and is yellow. Files the program writes are
  fine.
- **Tests.** If the project has `tests.py`, `test_*.py`, `*_test.py` or a
  `tests/` folder, they run with pytest when it is installed in the
  interpreter, otherwise with `unittest`. The full output is underneath. A
  `testCommand` in `.spawn/project.json` replaces both.

**How the Tests line reads.** The counts are the test runner's own, and a
skipped test is never counted as a pass:

| What happened                                  | Colour | The line says                                                  |
| ---------------------------------------------- | ------ | -------------------------------------------------------------- |
| Every test that ran passed                     | green  | how many passed, then how many were skipped, if any            |
| Some failed or had errors                      | red    | how many of the total failed, had errors, passed, were skipped |
| Every test was skipped                         | yellow | that no tests ran, and how many were skipped                   |
| Test files exist but hold no tests             | yellow | that no tests were found to run                                |
| A test file could not be imported              | red    | that the tests could not be loaded                             |
| The tests need pytest and this Python has none | yellow | that no tests ran because pytest is not installed              |
| The project has no test files                  | grey   | that there is nothing to run                                   |

Tests marked as expected failures (xfail) are listed separately too. A
yellow Tests line is not a pass: nothing was checked.

**What was checked.** Under the checklist one line states the facts: which
file ran (as saved on disk, or "the last saved version" if you had unsaved
changes), which Python with its full path, and in which folder. Compare
them with what your course asks for.

**What a passing check shows, and what it does not.** A passing check shows
that the file runs from a fresh start and that its tests pass on this
computer. It does not show that the program is correct for other inputs, and
it cannot know what your teacher's own tests look for. The same sentence is
shown with every result.

Cancel stops whatever is running. The check never touches the Output tab or
the Metrics tab.

**When something goes wrong.** Under a traceback, SPAWN adds a short card for
the errors people meet most: what happened in plain words, the numbers from
the message side by side (both shapes, both devices, the path and the folder
the program ran in), the line in your own code, and what to do. Where SPAWN
can help, the card has a button that says exactly what it will run:

- `ModuleNotFoundError: No module named 'sklearn'` → a button that installs
  scikit-learn and names the command it runs. The command is echoed in the
  Output tab and its output streams there; when it finishes the card says so
  and asks you to run again. SPAWN uses `uv add` for the project's own `.venv`
  with a `pyproject.toml`, `uv pip install --python …` for any other
  environment, and never installs into the operating system's Python: with
  the system interpreter selected the button offers to create a `.venv` first
  and opens Select Python Interpreter. The button appears only for packages
  SPAWN knows (numpy, pandas, scikit-learn, torch and about 70 more). For any
  other name the card shows the command as text and asks you to check the
  spelling first, because a typo such as `sklern` could install an unrelated
  package. If the name is one of your own files elsewhere in the project, the
  card explains Python's import path instead.
- `FileNotFoundError` → the card shows the path and the folder the run
  started in, checks the disk, and if the file is in the project folder (or
  next to the script) offers to run from there instead, which saves that
  choice for this project and runs again.

The card knows the Interactive Console too: `NameError` on a name the console
holds says that the name exists there but not in this file,
and a pandas `KeyError` names the DataFrame to print `.columns` on. Covered:
missing modules and files, undefined names, missing keys and columns, index
out of range, `None` where a value was expected, division by zero, runaway
recursion, syntax and indentation errors, `input()` at end-of-file, wrong
attribute names, text that is not a number, text mixed with numbers, wrong
argument counts, and for numpy / torch / scikit-learn: shape mismatches,
tensors on different devices, dtype mismatches, tensor-to-numpy conversion,
and running out of GPU or system memory. Close a card with its ×; Settings ›
Run › **Explain errors in plain words** turns them all off. Everything
is a hand-written rule: nothing is sent anywhere.

Other error notices (the small messages at the edge of the window, for
example when a file cannot be saved) stay until you click them.

### 4. Run in the Interactive Console (persistent kernel)

Put `# %%` lines in your file to make cells. Then:

- **Shift+Enter** runs the cell under the cursor and moves to the next.
- **Ctrl+Shift+Enter** runs it and stays.
- **Alt+Enter** runs the selection, or the current line.
- **Ctrl+Shift+F5** runs the whole file in the Interactive Console.

Each `# %%` line also has a small run button at its end. Lines above the
first `# %%` (usually the imports) are a cell too, with their own run button
on the first line; run them first. A
file with no `# %%` lines has no cells: Shift+Enter is an ordinary Enter
there, and Ctrl+Shift+F5 runs the whole file in the console. A syntax error in a cell is reported on its real line in the
file.

The first run starts the console under the selected interpreter. The Output
tab then reads `Console started. It has no variables yet.` under the label of
that first cell. Variables stay in the console until you restart it or clear
them from ☰ › Console. Ctrl+Shift+. interrupts a running cell.

**The status bar says what the console holds.** The console item reads one
of:

| Status bar                   | Means                                                    |
| ---------------------------- | -------------------------------------------------------- |
| `Console off`                | It is not running. Running a cell starts it.             |
| `Console starting`           | It is starting.                                          |
| `Console ready, empty`       | It is running and has no variables yet.                  |
| `Console ready, 7 variables` | It holds that many variables from the code you have run. |
| `Console busy`               | It is running code.                                      |
| `Console stopped`            | It stopped unexpectedly. Click the item to restart it.   |

The number is the number of entries in the Variables tab. The top of the
Variables tab shows the same state, for example "ready, 7 variables".

**Each cell shows whether it has run.** The run button at the end of a
`# %%` line (and on the first line, for the lines above the first `# %%`)
changes its text:

| The button reads                    | Means                                                       |
| ----------------------------------- | ----------------------------------------------------------- |
| `▶ run`                             | The cell has not run in this console.                       |
| `running…`                          | It is running, or waiting for the cell before it to finish. |
| `▶ run · ran 14:02`                 | It ran at that time without an error.                       |
| `▶ run · error 14:02`               | It ran at that time and stopped with an error.              |
| `▶ run · edited since it ran`       | You have changed the cell's code since it last ran.         |
| `▶ run · ran before the cell above` | It ran, and after that a cell above it was run again.       |

Hover the button for a sentence that says the same. The last two rows
describe your code and the order of your runs. They do not say the result is
wrong. "Ran before the cell above" means the result may depend on values the
cell above has since replaced; run the cell again to be sure. Adding or
removing blank lines at the end of a cell does not count as an edit. When the
console restarts, stops or has its variables cleared, every cell goes back to
`▶ run`, because the console no longer holds anything those cells made.

**Edited since this ran.** When you change the code of a cell, a selection or
a file after it ran in the console, the results it produced are still in the
Output tab, and they came from the earlier code. SPAWN marks them: the first
line of the block gains ` · edited since this ran`, for example
`Cell · lines 12 to 20 · the console remembers variables · edited since this ran`,
and the block is drawn in the muted text colour. A table or chart in the
block shows the note "edited since this ran" above itself. Hover a marked
line to read: "The code that produced this has been edited since it ran. What
is shown here came from the earlier code." Run the code again for results
from the code as it is now. If you undo the change, the note goes away.
Results from Run (F5) are never marked this way: they are the record of a
program that has finished.

A bare expression at the end of a cell echoes its value, and the value
renders by its type:

| Value                                                                                            | Renders as                                                                                              |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| matplotlib figure, or any `plt.show()`                                                           | the figure inline, on the theme's plot colours, every figure in order                                   |
| pandas / polars DataFrame or Series                                                              | scrollable table: its own row labels, dtypes, null counts, stats on hover, sort, more rows on scroll    |
| numpy / torch / jax array                                                                        | card: shape, dtype, device, min / max / mean / std / NaNs, heatmap preview                              |
| square array of whole numbers that could be a confusion matrix                                   | the array card, with a **View as confusion matrix** button (see below)                                  |
| 4-D array shaped like a batch of images: (N, C, H, W) or (N, H, W, C)                            | thumbnail grid, with a line saying why and a button back to the array card                              |
| 3-D array that could be images: (N, H, W) or (C, H, W)                                           | thumbnail grid if it is `uint8`; otherwise the array card, with a **View as images** button (see below) |
| dict of dicts of numbers (`classification_report(output_dict=True)`), flat dict, list of records | table                                                                                                   |
| anything with `_repr_html_` / `_repr_png_` / `_repr_svg_`                                        | that, sandboxed                                                                                         |
| everything else                                                                                  | its repr                                                                                                |

**Tables.** The left column of a pandas table shows the DataFrame's own row
labels (its index) on every page, so a filtered or shuffled table keeps the
labels it has in Python. Click a column heading to sort by it; click again
for the other direction, and a third time to stop sorting. A caption above
the table says what was sorted:
"across all 500 rows" when the Interactive Console sorted the whole table,
or "among the 200 rows loaded so far (of 500)" with the reason when it could
not (a polars table, more than two million rows, or a column that mixes
types). **Clear sort** puts the rows back. If more rows cannot be loaded, the
table says why, keeps the rows it has and offers **Retry**. A table from
before the console was restarted says so and asks you to run the cell again.
Very wide or very large tables are cut down, and a note under the table says
how: the first 200 columns are shown, statistics cover the first 50 columns
and the first 1,000,000 rows, and a text cell is cut at 300 characters.

**View as confusion matrix, View as images.** A shape does not say what an
array means. A square array of whole numbers may be a confusion matrix, but
it may also be a distance table or a small picture. So SPAWN shows the plain
array card and offers the other view as a button: **View as confusion
matrix** (totals, accuracy, per-class precision, recall and f1) or **View as
images** (a thumbnail grid). Choose
it if you know that is what the array is; a second button goes back. SPAWN
picks the special view by itself only when something supports it, and then a
line above it says why, starting "Shown as a confusion matrix because" or
"Shown as images because". Examples: a `pd.crosstab` whose rows and columns
are both named; two lists among your variables, named the way labels
usually are, that give exactly these counts; a 4-D array in the usual shape
of an image batch; a 3-D array stored as `uint8`, the usual type for pixels.

Beside **Files**, the **Variables** tab lists every variable with its shape or value,
most recently changed first; click one to inspect it. Hovering a name in the
editor while the console is idle shows a compact card with the same
information.

**Starting again from nothing: the Console menu.** These commands are in
☰ › Console and in Search all commands (Ctrl+Shift+P). None has a keyboard
shortcut.

| Command                               | What it does                                                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Run All Cells Above**               | Runs every cell from the top of the file down to the cell the cursor is in, in the console as it is. No restart. |
| **Restart and Run All**               | Restarts the console, then runs every cell of the file from the top.                                             |
| **Restart and Run Through This Cell** | Restarts the console, then runs the cells from the top down to the cell the cursor is in.                        |
| **Restart Interactive Console**       | Restarts the console. Every variable is cleared. The Output tab reads `Console restarted. It has no variables.`  |
| **Clear Variables**                   | Removes your variables without restarting Python. See below: this is not a complete fresh start.                 |
| **Inspect State**                     | Opens the Variables tab with a few sentences above the list about the console and what has run in it.            |

The three commands that run several cells run them one at a time. Each cell
gets its own label in the Output tab and its own state on its run button. If
a cell stops with an error, the cells below it are not run, and a line says
so: "The cell at lines 12 to 20 did not finish, so the cells below it were
not run." Empty cells are skipped. **Run All Cells Above** used to send all
of those cells to the console as one piece; it now works cell by cell like
the other two.

The two "Restart and Run" commands are also in a small menu on each cell:
press the ▾ beside the cell's run button, or right-click the run button.
From there, **Restart and Run Through This Cell** stops after that cell.

**When SPAWN asks first.** A restart or a clear loses your variables, so
SPAWN asks before it does either, and names what will go: "Restart the
console? These 7 variables will be cleared: df, model, X, y and 3 more. Files
on disk are not changed." The buttons are **Restart** (or **Restart and
run**) and **Keep variables**. It asks only when there is something to lose.
A console with no variables restarts without a question. The restart button
in the Variables tab (the bin icon) asks the same question.

**Clear Variables is partial.** It asks: "Clear 7 variables? Imported
libraries stay loaded, and settings changed inside them (random seeds, plot
styles) are not reset. Restart for a completely fresh start." The buttons
are **Clear variables** and **Keep variables**. In detail:

- Every name your code made is removed: variables, functions, classes, and
  the names of imported libraries such as `pd`. Run your `import` lines
  again before you use them. They are quick the second time, because Python
  still has the libraries loaded.
- Whatever your code changed inside a library stays changed: a random seed
  you set, a plot style you chose.
- Afterwards the Output tab reads "Variables cleared. Imported libraries are
  still loaded." A table from before the clear can no longer load more
  rows. It says its variable was removed when the variables were cleared, and
  asks you to run the cell again.
- The command is available only while the console is ready (not while it is
  off, starting, busy or stopped).

Use **Restart Interactive Console** when you want to be sure nothing is left
over. Use Run (F5) to see what the file does on its own.

**Inspect State** shows, above the list of variables: the Python version and
the path of the interpreter; when the console started and how many times
code has run in it, with the files that code came from; the working folder;
and, for the file in the editor, which cells have been edited since they ran
and which ran before a cell above them. For example: "In train.py, the cell
at line 12 has been edited since it ran." If the console is not running it
reads "The Interactive Console is not running. Run a cell to start it." The
× at its corner hides it.

**Values next to your code.** After a cell, a selection or the whole file
runs in the Interactive Console, a faint label at the end of a line shows
what a variable holds: `x = data[:, 2]  → (400,) float64`. Arrays and
tensors show shape and dtype (and the device for torch), a DataFrame shows
`rows×cols`, a number shows its value, a string a short repr, a list or dict
its length (`list[400]`), a model its class name and parameter count. Hover a
label for the full summary.

A label means **what the console holds now**. It is not a record of what
that line did when it ran. To keep that honest, SPAWN shows each name at most
once, and leaves the label out when it cannot be sure:

- A name is labelled on the last line that assigned it, in the run that
  assigned it most recently. If `total = 0` is followed later by
  `total = total + 45`, only the later line gets a label.
- The variable of a `for` loop (`for i in ...`) is never labelled.
- A line inside an `if` or a loop is labelled only when the run visibly
  created or changed the variable, and not at all when two such lines assign
  the same name.
- A cell that ended with an error labels nothing.
- Assignments inside `def` and `class` bodies get nothing.

So a loop that adds up a total shows no label on the line inside the loop.
The **Variables** tab always has the full list. Editing a line hides its
label until you run it again, switching tabs keeps the labels, and
restarting the console clears them all. Only the Interactive Console feeds
this: a run with F5 shows nothing beside the code. Turn it off with ☰ › View › Inline values, "Toggle
Inline Values" in Search all commands, or Settings › Editor › "Show values
beside the code".

**Dataset checks.** When a cell creates or changes a pandas or polars
DataFrame, or a 2-D numpy array with at least 20 rows, a **Dataset check**
card appears after the cell's output: `Dataset check: df · 400 rows × 5
columns`. It lists, in plain words, what could trip up a model:

- **Missing values**, counted per column ("age: 12 missing of 400 (3%)").
- **Possible class imbalance** in the target column: one class holds most of
  the rows, so a model can score well by always answering that class.
- **Possible leakage**: a column that matches the target almost exactly
  (correlation ≥ 0.99, or one value per class) may be the answer in disguise.
- **Features on very different scales**: the widest and narrowest numeric
  columns when they differ by 1000× or more; scaling helps most models.
- **Duplicate rows**, **constant columns**, a column that **looks like an
  ID** (a different whole number in every row), and **text that looks
  numeric** (strings like `"12.5"` that need `pd.to_numeric`).

**The target is a guess, and you can correct it.** Class imbalance and
leakage are judged against a target column: the one you want to predict.
SPAWN guesses it from the name (`target`, `label`, `y`, `class`, `species`,
`survived`, `diagnosis` and the like) or takes a last column with few
distinct values. The card says "Target (a guess)", names the column and
gives the reason. If the guess is wrong, pick the right column in the
**Target column** list on the card, or **No target** if there is none, or
**Guess for me** to go back. The card is checked again with your choice.
Because the target is a guess, findings that depend on it are worded as
possibilities.

**Check again.** A card describes one moment, and says which: the time, and
the cell (file and line) that had just run. Later changes are not in it. A
fix that keeps the shape, such as filling in missing values, does not make a
new card appear, so press **Check again** on the card to check the variable
as it is now. The card then says it was checked again at your request.

A clean frame says **No problems found**. **Columns** folds out a table of
type, missing and distinct counts per column. Big frames are checked on their
first 50 000 rows and the card says so; the checks stop after 200 ms so they
never slow a cell down. Each variable is checked by itself once, and again
when its shape or size changes; at most three new datasets are checked per
cell. **Don't check this variable again** silences one variable for the
session.
Settings › Run › Interactive Console turns the checks off. The checks are
fixed rules, not a model, and they run inside your own interpreter.

**Suggestions about your hardware.** Sometimes a one-line note appears under
the results header after a run: your tensors are on the CPU while CUDA or MPS
is available; one variable is a large share of this machine's memory; your
variables together are; or the console is holding most of what is still free
and a restart would give it back. Only one shows at a time. **Later** hides
it until you next start SPAWN; **Dismiss** means never show that one again.

### 5. Read the Metrics tab

Print metrics as `name: value` or `name=value` (any name), count epochs as
`epoch 3/10`, or use tqdm, and the **Metrics** tab fills in while the run is
going. SPAWN switches to it by itself only when the run looks like training (a
name such as loss or accuracy, a tqdm bar, or epoch progress); a setting
turns that off.

These common ways of printing are read:

| You print                            | SPAWN reads                                                       |
| ------------------------------------ | ----------------------------------------------------------------- |
| `loss: 0.234` or `loss=0.234`        | a point on the `loss` curve                                       |
| `train_loss=0.1234 val_loss=0.2345`  | two curves on one chart, training and validation                  |
| `Train Loss: 0.52 \| Val Loss: 0.61` | the same: "Train Loss" and "Val Loss" stay two curves             |
| `loss: 1.23e-04`                     | the number 0.000123                                               |
| `Accuracy: 92.5%`                    | 92.5, kept as a percentage: the axis and every label show the `%` |
| `epoch 3/10`, `Epoch [1/10]`         | the epoch and how many there are                                  |
| `Step [100/600]`, `step 100/600`     | the step, shown beside the epoch                                  |
| a tqdm bar                           | progress, rate and time left                                      |

A value is never rescaled: `acc: 0.925` stays 0.925 and `Accuracy: 92.5%`
stays 92.5%. Ordinary sentences are left alone: "I did it 3 times" is not a
step, the last line of a traceback is not a metric, and a bare `Error 404` is
not charted unless the run has also printed an epoch or a step. When two
different names on a line would end up as the same curve, SPAWN charts
neither; the output still shows the line.

- one chart per metric; `loss` and `val_loss` (or `train_*` / `val_*`) share a
  chart with the divergence gap shaded and the signed gap in the legend;
- elapsed time, rate (it/s from tqdm, else epochs or lines per second),
  progress and ETA;
- the value axis fits the bulk of the data; an isolated spike (a first-epoch
  `val_loss` of 6.78) sits off-scale as a marker with a count, so the rest of
  the curve stays readable. Each chart has an **auto / full / log** toggle;
- metrics that cannot exceed 1 (`acc`, `accuracy`, `precision`, `recall`,
  `f1`, `auc`, `iou`, `dice`, `map`, `top5`, anything ending in `_acc`) never
  get an axis above 1.0 in auto or full mode while every value is between 0
  and 1; accuracy printed as a percentage (`acc: 87.5`) keeps its own axis;
- values printed fewer than three times (`hidden=64`, `accuracy 0.923`) are
  listed above the charts, not charted;
- the kept runs (five unless you change it, see Run history below) are
  overlaid as dashed lines you can toggle per run; the strip above the
  charts lists them.

Add your own regexes under Settings › Run patterns (one capture group for the
number).

**Training notes.** While the run streams, SPAWN reads the curves and, above
the charts, writes a note when it sees one of six things. Every note has two
parts. The first sentence is what the printed numbers did, and where. The
second is what that can mean, always worded as a possibility, because SPAWN
sees numbers and not your model.

| What the numbers did                                                                           | What the note says it can mean                                                                                                |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Validation loss was lowest at some epoch and has risen since, while training loss kept falling | "This can indicate overfitting": the model fits the training data more closely without getting better on data it has not seen |
| A value became NaN (not a number) or infinite                                                  | for a loss: a learning rate that is too high, a division by zero, or the log of zero                                          |
| A loss rose to many times its lowest value                                                     | "This can happen when the learning rate is too high."                                                                         |
| A loss changed by less than a small percentage over many epochs                                | the model may have finished learning (converged), or the learning rate may be too small                                       |
| A loss stayed at exactly the same value                                                        | the model's weights may not be updated: the optimizer step is not called, or the weights are frozen                           |
| Training and validation accuracy are many percentage points apart                              | overfitting, or a validation set that differs from the training data                                                          |

A lowest point on a curve is only that. No note says or implies that a model
was saved there; whether one was saved depends on your code. Each note is
marked `likely` or `possible` and worded to match. Click a note to jump
to its chart, where a dashed marker shows the step it refers to; the ×
dismisses it for this run. The checks are deliberately cautious, so nothing
appears in the first few epochs, and a noisy but healthy run stays quiet.
Print `loss: nan` and the value is kept as an event rather than a point, so
the chart stays readable. Turn it off under Settings › Run › "Point out
training problems above the charts".

**Run history.** SPAWN keeps the last five finished runs of each project,
whether or not they printed metrics. Settings › Run › "Runs to keep for
comparison" changes the number, from 0 (keep none) to 20; a lower number
takes effect at the next run. The runs are still there after a restart. They
are not saved inside your project folder: they are in SPAWN's own `runs.json`
(see [Where things live](#where-things-live)), and only the eight most
recently used projects keep their history.

Each kept run holds: a copy of the file as it was saved on disk when Python
started, which is exactly what Python ran; the Python that ran it; the folder
it ran in; its arguments; how it ended; the final value of each metric and
the best validation value.

A kept run does **not** hold the files your program imports, your data files,
or the packages that were installed. So the same code can give a different
result later, and the history cannot tell you that a helper file or a dataset
changed. The code diff says this too.

**Ran saved version.** If a file had unsaved changes when a run started and
"Save all files before running" was off, Python ran the last saved version.
The run is marked **Ran saved version** in the runs strip, and the kept code
is the saved version, not what the editor showed.

**Clear history** in the runs strip (or "Results: clear run history for this
project" in Search all commands) forgets every kept run of the open project,
after asking. Your files are not changed. It cannot be undone.

**Compare two runs.** Press **Compare** in the runs strip, tick two runs, and
the Metrics tab explains the difference in plain sentences: "Learning rate
went 0.01 → 0.1. final val_acc dropped from 0.91 to 0.84 (7 percentage
points). best val_loss improved: 0.42 at epoch 9 → 0.31 at epoch 6." Scores
and losses are called better or worse; values that are neither, like the
learning rate, just rose or fell.

**Percent and percentage points.** Two sizes of change are easy to confuse,
so Compare words them differently. A share such as accuracy, precision or
recall moves in **percentage points**: from 0.50 to 0.75, or from 50% to
75%, is "25 percentage points", not "50%". Any other metric gets a relative
change: "final loss improved 26% (0.42 → 0.31)" means the loss is 26% lower
than it was.

**Python and folder notes.** A changed result is not always a changed file.
If the two runs used different Pythons, Compare says so and names both, and
reminds you that installed packages can differ between them. If they ran in
different folders, it names both and reminds you that a file opened by name
is looked for in that folder. If a run did not record these, Compare says it
cannot tell.

SPAWN finds the settings by looking for simple
`name = value` lines and keyword arguments such as `lr=0.01` in the two
versions of the file, and names the common ones in words (learning rate,
batch size, epochs, dropout, hidden size, weight decay, seed…). Below the
sentences: a table of every final metric for both runs with the change, and a
diff of the code with unchanged lines folded (click "⋯ N unchanged lines" to
unfold). "No code changed between these runs" and "Same result" say so when
nothing moved. Runs from different files can be compared too; a note says
which files. A small dot on a run in the strip means its code differs from
the run before it. Press **Close** to get the charts back.

### 6. Read the handout

Click a `.docx` in Files and it opens as a read-only tab in SPAWN's type
and colours: headings, lists, tables, images, emphasis and code-styled
paragraphs. Text is selectable, so pseudocode copies straight into your
file. Word highlights use a double underline and the current theme's accent.
When several highlight colours appear, labels such as [green] and [red]
identify the original colours. Each continuous highlight gets one label,
even across bold text. Labels follow highlighted code to preserve its
indentation. The labels stay out of copied text. Find
outlines matches inside a highlight and keeps the original emphasis.

Simple Word equations in the main document appear as text. For example,
`(x)^(2)` means x squared. SPAWN also handles subscripts, square roots and
fractions. Each line of a display equation stays separate. If a whole
equation line has one highlight colour, SPAWN keeps it. For partial or
mixed highlights, check the original as indicated by the note. Word's structured
brackets (as in (x+1)²), functions (such as log x), sums and some special
letter styles can change meaning when flattened. For those equations you
will see a note pointing to the original document. Check the original for
exact layout, footnotes and complex notation. Links in a handout do not open. SPAWN never changes the Word file.

The bar at the top of a document has:

- **Find in document.** Type at least two letters. Enter goes to the next
  match and Shift+Enter to the previous one; Escape clears the search.
- **Zoom**: `−`, the percentage, `+`. Each document has its own zoom, from
  60% to 250% in steps of 10. Click the percentage to go back to 100%. It
  does not change the size of your code or of the rest of SPAWN.
- **⟳** reads the file again from disk, for when the handout was replaced.

If a document cannot be opened (it was moved or deleted, it is open in Word,
or it is not a Word document), a message says so in its place.

**Pin Handout.** A handout in a tab disappears when you switch to your code.
Pinning keeps it on the left of the code while you work.

- **To pin:** press **Pin Handout** in the document's bar, or right-click
  the document's tab and choose **Pin Handout**, or run "Pin Handout" from
  Search all commands (Ctrl+Shift+P). The command works when a document is
  showing, or when exactly one is open.
- **What happens to the tabs.** The document leaves the tab strip and SPAWN
  prefers the Python file you used last, then another text file.
  With no text file open, the editor
  offers **New file** and **Open a file**. One handout can be pinned at a
  time; pinning another puts the first back in a tab. Opening a pinned
  document again reveals it beside the active file when there is room.
  If the sidebar leaves too little space for both, SPAWN unpins the
  handout and opens it in a tab. Your previous file stays open.
- **What happens to the results.** If the window is too narrow for the
  handout, the code and the results side by side, the results move below
  the code. Unpinning moves them back, unless you moved them yourself in
  the meantime.
- **It keeps its place.** Switching code tabs, running, checking and
  showing or hiding the results leave the handout's scroll position, search
  and zoom as they were.
- **To resize:** drag the divider between the handout and the code. With the
  keyboard, Tab to the divider and press ← or →; Enter or a double-click
  resets the width. "Make the pinned handout wider" and "Make the pinned
  handout narrower" in Search all commands do the same. The code always
  keeps a usable width.
- **To hide it for a while:** press **‹** in the handout's bar. The handout
  folds to a thin strip labelled Handout; click the strip to bring it back.
  "Show or hide the pinned handout" in Search all commands does the same.
  In a window too narrow for both, the handout folds to the strip by itself.
  Click the strip then and the document opens in a tab, so you can still
  read it; widen the window to have it beside your code again.
- **To unpin:** press **Unpin** in the handout's bar, or run "Unpin Handout".
  The document goes back to a tab at the end of the tab strip. Your code
  stays in view. If the editor was empty, the handout opens again.
- **Find follows the keyboard.** Ctrl+F searches the handout when you last
  clicked in the handout, and the code when you are in the code.
- **Nothing in the handout changes your code.** While the keyboard is in the
  handout, Undo, Redo, Select all, Select line and Select Python block do
  nothing. Run and Check still act on the code file that is showing.
- The pin is remembered with the session and comes back when you reopen
  SPAWN. Closing the project, or opening another, clears it.

None of the Pin Handout commands has a keyboard shortcut.

### 6b. Line length, and selecting whole lines and blocks

**How long is this line?** The status bar shows the length of the line the
cursor is on, beside the line and column: `Ln 12, Col 5 · 83 chars`. It
counts the whole line wherever the cursor is in it. Indentation and spaces
at the end count; a tab counts as one character; the line ending does not
count. A line that wraps on screen is still one line. The count is hidden
when no code file is showing. Clicking it still opens Go to line.

By default the count is only a number, whatever the length. Some courses
ask for lines of at most 79 characters (the PEP 8 style guide). Settings ›
Editor › **Line length reference** offers Off, 79, 89, 99 and Custom (a
number from 1 to 9999). With a reference chosen, the count is tinted when
the line is longer than the reference, and looks normal at or below it; its
tooltip names the reference. That is all it does. Nothing is wrapped,
changed, underlined or marked as a mistake, and Check ignores it.

**Selecting from the line numbers.**

| Do this on a line number   | Selects                                                           |
| -------------------------- | ----------------------------------------------------------------- |
| Click                      | the whole line, with its indentation and its line break           |
| Drag up or down            | every line you drag across                                        |
| Shift+click another number | every line from the selected one to that one, in either direction |
| Double-click               | the whole Python block or statement around that line              |

A block is the smallest piece of Python with more than one line that
contains the line: on a `def` line, the whole function with its decorators;
on a `for` or `while` line, that loop; on an `if`, the whole
`if` / `elif` / `else`; inside a call spread over several lines, the whole
statement. If the code does not parse there, or the file is not Python, a
double-click selects the line.

The selection is an ordinary one: copy, cut, Tab and Shift+Tab work on it.
Selecting never runs anything. Hovering the line numbers shows a reminder
of the gestures.

From the keyboard, with the cursor in the code:

| Key          | Does                                              |
| ------------ | ------------------------------------------------- |
| Ctrl+L       | Select line (the lines the selection touches)     |
| Ctrl+Shift+B | Select Python block (the block around the cursor) |

Both are in ☰ › Edit and in Search all commands, and both work when line
numbers are hidden.

### 7. Code help

Suggestions as you type, problem underlines, hover documentation, the popup
that lists a function's parameters, go-to-definition (F12), find references
(Shift+F12) and rename (F2) come from pyright, the standard Python language
server, running against the interpreter you selected, so imports resolve
exactly as they will when the code runs. The status bar shows **Code help:**
on, off, starting, not set up, or stopped.

**Accepting a suggestion.** Tab always accepts the highlighted suggestion.
Enter accepts it only when it completes the word you are typing; when the
word is already whole (you typed `break`), Enter starts a new line.

**The parameter popup.** After you type a function's opening bracket, a popup
lists its parameters. Escape hides it until the next bracket and
Ctrl+Shift+Space shows it again. Settings › Editor › Code help turns it off
for good.

**Rename** changes the name within the current file only. Other files that
use the name are not changed.

Pyright is a Node program that students rarely have installed, so SPAWN
finds it in this order: a path you set in Settings, `pyright-langserver` on
PATH, or, if you turn on "Download the code-help program automatically
(pyright, through uv)" in Settings › Editor, uv
fetches pyright and its own Node.js into uv's cache (about 250 MB, once).
Nothing is added to your project. Without any of those the status bar reads
"Code help: not set up" and everything else works.

**Problems shown** is a setting with three levels, defaulting to Essential:
things that stop the code running or are clear mistakes (undefined names, bad
imports, wrong arguments, obvious type mismatches, syntax errors). Standard
is pyright's usual set; Strict is everything. Messages keep pyright's own
wording and rule names; hover an underline to read it. Hovering a name shows
its documentation and, when the Interactive Console is idle and knows the
name, its live value beneath.

### 8. Make it yours

Ctrl+, opens Settings: theme, the SPAWN character, the font and text size for
menus and buttons and for code, line spacing, zoom, indent size, word wrap,
line numbers, highlighting the line the cursor is on, the line length
reference, values beside the code, code help
(on or off, which problems are shown, the parameter popup, downloading
pyright through uv), autosave (off / after a delay / on focus change),
removing spaces at the ends of lines and ending the file with an empty line
when saving, save before run, clear the output on each run, switching to the
Metrics tab, desktop notification when a run finishes while you are
elsewhere, explaining errors in plain words, the folder the program runs in,
run patterns, runs to keep for comparison, dataset checks, training notes and the
check-before-submitting time limit. Zoom with Ctrl+= and Ctrl+-.

There are 22 themes: well-known palettes (Tokyo Night, Catppuccin, Dracula,
Nord, Gruvbox, Solarized, One Dark, Rosé Pine, Everforest, Kanagawa, GitHub
Light), SPAWN's own (Pond, Bog, Lily, and the minimal Ink and Paper) and two
high-contrast themes. On Omarchy there is one more, named Omarchy: it follows
the system theme and is the default there until you pick another. **Choose
Theme…** (☰ › View › Theme, Search all commands,
or a click on the theme name in the status bar) lists them with colour
swatches: the arrow keys preview each one on the whole app, Enter keeps it,
Escape goes back.

Themes are JSON files. ☰ › View › Theme has three entries: "Choose theme…"
opens the list described above, "Reload themes" reads the theme files again,
and "Where are my themes?" shows the folder where your own go
(`~/.config/dev.stonetoad.spawn/themes/` on Linux). See `docs/THEMES.md` for
every token, including the CSS or SVG filter layer over the editor.

## Every keyboard shortcut

`Ctrl` is `⌘` on macOS, except tab cycling, which stays Ctrl+Tab because
⌘+Tab switches apps, and Ctrl+Space, which stays Ctrl. All of these are also
in the ☰ menu and in Search all commands (Ctrl+Shift+P), and F1 lists them
inside the app.

### Files and projects

| Key          | Does                                                             |
| ------------ | ---------------------------------------------------------------- |
| Ctrl+N       | New file (named in Files when a project is open)                 |
| Ctrl+O       | Open a file                                                      |
| Ctrl+Shift+O | Open a project                                                   |
| Ctrl+S       | Save                                                             |
| Ctrl+Alt+S   | Save all                                                         |
| Ctrl+W       | Close tab (asks if the file is unsaved)                          |
| Ctrl+P       | Go to file (fuzzy, over the project)                             |
| Ctrl+Shift+F | Find in files                                                    |
| Ctrl+Q       | Quit (asks if anything is unsaved or a program is still running) |
| F2 / Delete  | In Files: rename / delete the selected entry (to the Trash)      |

Print is in ☰ › File (no key). The Close and Quit prompts offer three choices: "Save", "Close without
saving" or "Keep open", and "Save and quit", "Quit without saving" or "Go
back". "Save as…" is Ctrl+Shift+S.

### Running

| Key              | Does                                                              |
| ---------------- | ----------------------------------------------------------------- |
| F5 or Ctrl+Enter | Run the current file                                              |
| F6               | Check the current file before submitting                          |
| Shift+F5         | Stop the program                                                  |
| Ctrl+I           | Jump to the answer box                                            |
| Enter            | In the answer box: send the answer                                |
| Ctrl+D           | In an empty answer box: no more input (programs started with Run) |

### The Interactive Console

| Key              | Does                                                                               |
| ---------------- | ---------------------------------------------------------------------------------- |
| Shift+Enter      | Run the cell under the cursor in the Interactive Console and move to the next cell |
| Ctrl+Shift+Enter | Run the cell and stay                                                              |
| Alt+Enter        | Run the selection, or the current line                                             |
| Ctrl+Shift+F5    | Run the whole file in the Interactive Console                                      |
| Ctrl+Shift+.     | Interrupt the Interactive Console                                                  |
| Ctrl+Shift+V     | Show or hide Variables                                                             |

These have no key and are in ☰ › Console: Run All Cells Above, Restart and
Run All, Restart and Run Through This Cell, Restart Interactive Console,
Clear Variables and Inspect State (section 4).

### Editor

| Key                   | Does                                                              |
| --------------------- | ----------------------------------------------------------------- |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo                                                       |
| Ctrl+A                | Select all                                                        |
| Ctrl+L                | Select line                                                       |
| Ctrl+Shift+B          | Select Python block                                               |
| Ctrl+F                | Find (in the code, or in the handout the keyboard is in)          |
| Ctrl+H                | Find and replace                                                  |
| Alt+G                 | Go to line                                                        |
| Alt+Z                 | Toggle word wrap                                                  |
| Tab / Shift+Tab       | Indent / dedent (4 spaces)                                        |
| Ctrl+/                | Toggle line comment                                               |
| Alt+↑ / Alt+↓         | Move line up / down                                               |
| Shift+Alt+↑ / ↓       | Copy line up / down                                               |
| Ctrl+D                | Select next occurrence                                            |
| Ctrl+Shift+K          | Delete line                                                       |
| Ctrl+] / Ctrl+[       | Indent / dedent selection                                         |
| Ctrl+Shift+[ / ]      | Fold / unfold the block (⌘⌥[ / ⌘⌥] on macOS)                      |
| Ctrl+Space            | Suggestions (they also appear as you type)                        |
| Tab                   | Accept the highlighted suggestion                                 |
| Enter                 | Accept the suggestion if it completes the word; else a new line   |
| Ctrl+Shift+Space      | Show the parameter popup again                                    |
| F12                   | Go to definition                                                  |
| Shift+F12             | Find references                                                   |
| F2                    | Rename symbol (within the current file)                           |
| Escape                | Close suggestions, the parameter popup, search, menus and dialogs |
| Escape, then Tab      | Move the keyboard out of the editor to the next control           |

Saving does not move the cursor.

### Tabs and panels

| Key                       | Does                                |
| ------------------------- | ----------------------------------- |
| Ctrl+Tab / Ctrl+Shift+Tab | Cycle tabs by most recent use       |
| Ctrl+PageDown / PageUp    | Next / previous tab                 |
| Ctrl+1 … Ctrl+9           | Jump to tab N                       |
| Ctrl+B                    | Show or hide Files                  |
| Ctrl+J                    | Show or hide the results            |
| Ctrl+Alt+J / K            | Results bigger / smaller            |
| Ctrl+Shift+J              | Results as big as possible, or back |

Drag the divider between the code and the results, beside Files, or beside a
pinned handout, to resize; double-click it to reset. Every divider also works
from the keyboard: Tab to it and press the arrow keys, and Enter resets it. Files also has a collapse chevron in its header
and, when hidden, a thin rail you can click to bring it back; its width is
remembered. Drag tabs to reorder; middle-click closes.

Switching tabs keeps each file's place: scroll position, cursor, selection and
undo history for code, and scroll position for a handout.

### App

| Key             | Does                                        |
| --------------- | ------------------------------------------- |
| Ctrl+Shift+P    | Search all commands (recent commands first) |
| Ctrl+,          | Settings                                    |
| Ctrl+= / Ctrl+- | Zoom in / out                               |
| Ctrl+0          | Reset zoom                                  |
| F1              | Keyboard shortcuts                          |

## Mouse and menus worth knowing

- **Right-click** an entry in Files, a tab, or the output for its actions.
- **Status bar:** the run state reads ready to run, running with the time so
  far, finished, ended with an error, or stopped; click it to show or hide the
  results. Click the interpreter to select a Python interpreter; the torch
  item to check again; the console item (`Console ready, 7 variables`) to show
  the Variables tab, or to restart the console when it reads
  `Console stopped`; **Code help** to restart it or set it up; the project name to open
  another; Ln/Col and the character count to go to a line; the theme name to
  choose a theme. **Memory**
  shows how much of the machine's memory is in use.
- **Results header:** the Output / Metrics / Check tabs; the face (or a dot)
  showing idle, running, finished or error; the file name, with the exact
  command, folder and exit code on hover; the elapsed time; Clear (the bin
  icon, on the Output tab); a ⋯ menu with find, copy, save, wrap, times and
  clear; a button that moves the results beside or below the code; and one
  that hides them. Run / Stop and Check are in the top bar.
- **Charts:** hover for a crosshair with every line's value at that step;
  auto / full / log per chart; checkboxes in the legend toggle previous runs.
- **Line numbers:** click selects the line, drag or Shift+click selects more
  lines, double-click selects the Python block (section 6b).
- **Tables:** click a column heading to sort; the caption says whether every
  row or only the loaded rows were sorted.
- **Confusion matrix:** click a cell to list the sample indices in it, with
  "copy as list".
- **Figures:** click to toggle natural size; right-click to copy or save.
- **Menus:** File, Edit, Run, Console, View (the Theme entry opens the theme
  list) and Help are
  all under the ☰ button at the top left. macOS also keeps a small system
  menu bar.

## Try it

Under **Try an example**, the start page offers **Python basics** and **My
first model**. Choosing either one copies three sets of files to
`Documents/SPAWN Examples` and opens the first file of the set you chose:

| Set            | Where it is copied                        | On the start page      |
| -------------- | ----------------------------------------- | ---------------------- |
| Python basics  | `Documents/SPAWN Examples`                | yes                    |
| My first model | `Documents/SPAWN Examples/my first model` | yes                    |
| Feature tour   | `Documents/SPAWN Examples/feature tour`   | no; open it from Files |

### Python basics

Nine short programs, one idea each. Run each with F5.

| File                             | Shows                                          |
| -------------------------------- | ---------------------------------------------- |
| `01_hello.py`                    | `print()` and the Run button                   |
| `02_variables.py`                | variables                                      |
| `03_input.py`                    | answering `input()` in the results             |
| `04_if_else.py`, `05_loops.py`   | decisions and loops                            |
| `06_lists.py`, `07_functions.py` | lists and functions                            |
| `08_guessing_game.py`            | a small game that puts them together           |
| `09_fix_the_mistake.py`          | an error on purpose, and how SPAWN explains it |

### My first model

Five exercises that take one small table from a text file to a trained
model. Do them in order. Each is an ordinary Python program.

| File                     | Needs   | How to run it                   | What you do                                                                                         |
| ------------------------ | ------- | ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `1_count_empty_cells.py` | nothing | F5                              | Read `fruit.csv` with a loop and count the empty cells in each column.                              |
| `2_inspect_and_fix.py`   | pandas  | Shift+Enter, one cell at a time | Load the same table with pandas, read the Dataset check card, fix what it found, press Check again. |
| `3_train_and_inspect.py` | pandas  | F5                              | Train a small model written in plain Python and list the fruits it got wrong, by their id.          |
| `4_learning_rate.py`     | nothing | F5, twice                       | Change `LR` from 0.15 to 0.015, write down what you expect, run it, and compare the two runs.       |
| `5_held_out.py`          | nothing | F5, twice                       | The same model, measured on 100 points it did not learn from.                                       |

The folder also holds `fruit.csv` and a `README.md`. `fruit.csv` is the data
for exercises 1 to 3: 121 rows of apples and oranges, with an id, a weight, a
width, a colour and the kind of fruit. The numbers are made up, and the gaps
and mistakes in it are there on purpose. Click it in Files to read it.
Exercises 4 and 5 make their own points and read no file.

How the exercises work:

- The questions are comments in the files. Most ask you to guess what will
  happen before you run something, and leave a line such as `# My guess:` to
  write on. Nothing checks your answers or keeps count.
- Exercise 2 is in three `# %%` cells. It is the one that uses the
  Interactive Console, so `df` is remembered from one cell to the next.
- Exercises 2 and 3 start with `import pandas`. If pandas is not installed,
  Python stops with `ModuleNotFoundError`. That is the real error. SPAWN's
  error card explains it and offers to install pandas. Then run the file
  again.
- To compare the two runs in exercises 4 and 5, open the Metrics tab, press
  **Compare** and tick the two runs (section 5).
- Every file also runs without SPAWN: `python 1_count_empty_cells.py` in a
  terminal, from that folder.

### Feature tour

One small program for each thing SPAWN does, for looking around the app.
Some need packages a first-week learner will not have yet:

| File                                      | Shows                                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `main.py`                                 | `input()` inside SPAWN                                                                              |
| `train.py`                                | live loss and accuracy curves, pure Python                                                          |
| `overfit.py`                              | a simulation (formulas, no model): `loss` vs `val_loss` with the gap shaded, a spike kept off-scale |
| `renderers.py`                            | Shift+Enter cells: dict → table, confusion matrix, image grids, array card (needs numpy)            |
| `dataframe.py`                            | a pandas table in the Interactive Console (needs pandas)                                            |
| `torch_train.py`                          | a training loop with PyTorch, and the torch version and device in the status bar (needs torch)      |
| `tensor_shapes.py`                        | a shape-mismatch error with clickable frames                                                        |
| `progress.py`                             | carriage-return bars                                                                                |
| `error.py`, `syntax_error.py`, `flood.py` | tracebacks and a 20,000-line flood                                                                  |

Three of these files were corrected:

- `overfit.py` trains nothing. Its numbers come from formulas. It now says so
  in its first printed lines: "This is a simulation: the numbers come from
  formulas, not from a model."
- `dataframe.py` and `torch_train.py` used to catch a missing package, print
  a terminal command and finish as if they had worked. They now import
  pandas and torch plainly. If the package is missing, the run stops with
  `ModuleNotFoundError`, and SPAWN's error card offers to install it.

**If you tried the examples before.** The feature tour folder used to be
called `more (data and machine learning)`. The next time you choose an
example, SPAWN renames that folder to `feature tour` and your files in it
come along. Two things follow:

- Entries under **Continue** that point into the old folder name no longer
  open. Open the file from Files instead.
- SPAWN never overwrites a file that is still there, so an older copy of
  `overfit.py`, `dataframe.py` or `torch_train.py` stays as it was. To get
  the corrected file, delete your copy and choose an example again.

If both folder names exist, SPAWN leaves both alone.

The Word handout `assignment.docx` is in the repository's `examples/tour`
folder. Choosing an example copies only the `.py` files and the tour's
`README.md`, so the handout is not copied. It is a sample for trying the
reader and Pin Handout, not a complete assignment: it has no starter code
and no tests. To try it, open `examples/tour` from a copy of the repository
as a project and click `assignment.docx` in Files.

## Not yet

- A download. SPAWN is built from source for now.
- Debugger with breakpoints and stepping. Proposed, not built; see
  [ROADMAP.md](ROADMAP.md).
- Delete to the Recycle Bin on Windows. There, SPAWN asks before deleting
  for good.
- Sorting a whole polars table. A polars table is sorted among the rows
  loaded so far, and the caption says so.
- Keeping one run as a baseline to compare every later run with. Proposed.
- A "Compare with previous run" button. For now, press Compare in the
  Metrics tab and tick the two runs. Proposed.
- Keyboard shortcuts for Pin Handout.
- Local highlights or checkboxes in a handout.
- Rename symbol across files: it renames within the current file only.
- PDF handouts, plotly figures, seaborn is fine but plotly needs its own
  renderer.
- Model architecture tree for `nn.Module`, scatter from (N, 2) / (N, 3)
  embeddings, attention heatmaps, per-layer weight and gradient histograms,
  shape tracing through a forward pass: all planned on top of the Interactive
  Console.
- Remote / SSH, notebooks, extensions: later, if ever.
- Links inside a `.docx` handout do not open.
- Conda environments are not discovered automatically (use Browse).
- If pyright was installed with nvm or volta, SPAWN may not find Node when
  opened from the dock or app menu. Set the pyright path in Settings, or turn
  on "Download the code-help program automatically (pyright, through uv)".

## Where things live

- Settings and session: `spawn.json`, and run history in `runs.json`, in
  `~/.local/share/dev.stonetoad.spawn/` on Linux,
  `~/Library/Application Support/dev.stonetoad.spawn/` on macOS and
  `%APPDATA%\dev.stonetoad.spawn\` on Windows.
- Your themes: `~/.config/dev.stonetoad.spawn/themes/*.json` on Linux,
  `~/Library/Application Support/dev.stonetoad.spawn/themes/` on macOS,
  `%APPDATA%\dev.stonetoad.spawn\themes\` on Windows.
- The examples: `Documents/SPAWN Examples`.
- The kernel script SPAWN runs in your interpreter:
  `~/.cache/dev.stonetoad.spawn/pool/pool.py` on Linux (written by SPAWN,
  stdlib only).
- Blank window on Linux (WebKitGTK + some GPU drivers): launch with
  `SPAWN_SAFE_RENDER=1 spawn`.
- Title bar on Linux: hidden on Hyprland, Sway, niri and river.
  `SPAWN_TITLEBAR=1 spawn` keeps it; `SPAWN_TITLEBAR=0 spawn` hides it
  anywhere.
