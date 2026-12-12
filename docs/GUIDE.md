# SPAWN: what it is, who it is for, and how to use it

_Status: 0.1, not yet released (December 2026). Everything below is built
unless marked "not yet"._

## What SPAWN is

SPAWN is a small Python editor for people learning Python, data science and
machine learning. It is a native desktop app (Tauri: a thin Rust host and a
web frontend). The installed Mac app is under 6 MB. The editor is CodeMirror 6. The whole interface is themed from
JSON token files, down to the plot colours.

What makes it different from a general Python editor is what happens when you
run code:

- **Run.** Press F5 (or the Run button) and the file runs as a fresh process
  with its output streaming into the results panel beside the code. Programs
  that call `input()` work: the question appears in the results with a box to
  type your answer. Traceback lines in your own files are clickable. You never
  leave the window for a terminal.
- **The Interactive Console.** A persistent Python kernel. Shift+Enter runs the `# %%` cell
  under the cursor into the same live namespace, so you load a dataset once
  and iterate on the model. Plain `.py` files, no notebook format, nothing to
  install in your environment.
- **It shows the right thing.** A bare value at the end of a cell renders by
  its shape and type, with no plot code: matplotlib figures inline, pandas and
  polars DataFrames as real scrollable tables, numpy and torch arrays as cards
  with stats and a heatmap, a square integer matrix as a labelled confusion
  matrix, an image batch as a thumbnail grid, a dict of metrics as a table.
- **The Metrics tab.** While a training script prints `loss: 0.23`, `epoch 3/10`
  or a tqdm bar, SPAWN draws live curves, pairs `loss` with `val_loss` on one
  chart with the gap shaded, tracks rate and ETA, and keeps the last runs to
  overlay for comparison.
- **Environment awareness.** The status bar always shows the interpreter,
  Python version, numpy and torch versions, the torch device (cuda / mps /
  cpu), GPU memory and system memory.
- **Handouts.** A `.docx` opens as a readable tab beside your code, so an
  assignment's instructions and pseudocode are right there.

## Who it is for

- **Students in ML and AI courses.** Assignments arrive as a `.docx` and a
  starter `.py`. You read the handout in one tab, write the code in the next,
  run it with F5, and see the loss curve, confusion matrix or DataFrame without
  writing a single line of matplotlib. `input()`-driven programs from
  introductory courses work too.
- **Practitioners iterating on models.** Load data once into the Interactive
  Console, run cells as you change the model, watch train and val diverge in
  the Metrics tab,
  and compare the last few runs on one chart.
- **People who care how their tools look.** Themes are data files; every
  colour, font, spacing and radius is a token, and the editor, chrome, output
  and plots change together. 22 ship, plus an Omarchy theme that follows the
  system theme on Omarchy.

It is not trying to be VS Code. A debugger is the next phase; the
run-and-inspect loop is where it aims to be the best tool available.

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

The start page has three choices:

- **New file** asks where to save the file and what to call it, then opens it
  empty. The folder you save it in becomes the project, unless that folder is
  your home folder, Documents, Desktop or Downloads: make a folder for your
  code if you want Files to show its neighbours. Opening a different project
  closes the saved tabs of the one before.
- **Try an example** copies nine short programs (`01_hello.py` to
  `09_fix_the_mistake.py`) to `Documents/SPAWN Examples` and opens the first.
  They are your copies: change them, break them, run them. Choosing Try an
  example again never overwrites a file you changed.
- **Open a project** opens a folder of your own code.

Under them, **Continue** lists the files and projects you had open recently.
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
  which Python is in use, and whether code help is on.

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
- **Deleting.** Delete in Files removes the file for good. It does not go to
  the Trash. SPAWN asks first.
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
File". Delete is permanent: the file does not go to the Trash, and the prompt
says so. Ctrl+P opens any file by fuzzy name; Ctrl+Shift+F searches inside
files. ☰ › File › Close project goes back to the start page.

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
environments are not searched yet; pick one with "Browse for a Python…".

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
at any interpreter; the choice is remembered per project. The bar also shows
numpy and torch versions and the torch device once the interpreter is probed.

### 3. Run a file (fresh process)

F5 or the Run button in the top bar runs the active `.py` file from the file's
own folder. Every open file is saved first (a setting). Output streams into
the **Output** tab of the results: what the program prints in the normal
colour, its error stream in amber, tracebacks in the error colour. Traceback
lines that point into your own files are links that jump to the line; lines
inside libraries are not links. Carriage-return progress bars redraw in place.
Shift+F5 or the Stop button stops the program.

The first line of a run reads "Running" and the file's name. Hover the file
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
  interpreter, otherwise with `unittest`. The check says how many passed and
  how many failed, with the full output underneath. A `testCommand` in
  `.spawn/project.json` replaces both.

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

The first run starts the console under the selected interpreter (the status
bar shows Console off / starting / ready / busy / error). State persists
across runs until you restart it from ☰ › Console. Ctrl+Shift+. interrupts a
running cell. A bare expression at the end of a cell echoes its value, and
the value renders by its type:

| Value                                                                                            | Renders as                                                                                                        |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| matplotlib figure, or any `plt.show()`                                                           | the figure inline, on the theme's plot colours, every figure in order                                             |
| pandas / polars DataFrame or Series                                                              | scrollable table: dtypes, null counts, stats on hover, sort, more rows on scroll                                  |
| numpy / torch / jax array                                                                        | card: shape, dtype, device, min / max / mean / std / NaNs, heatmap preview                                        |
| square non-negative integer matrix (`confusion_matrix`)                                          | labelled heatmap with totals, accuracy, per-class precision / recall / f1; click a cell to list the samples in it |
| array shaped (N, C, H, W), (N, H, W, C), (N, H, W), (C, H, W)                                    | thumbnail grid                                                                                                    |
| dict of dicts of numbers (`classification_report(output_dict=True)`), flat dict, list of records | table                                                                                                             |
| anything with `_repr_html_` / `_repr_png_` / `_repr_svg_`                                        | that, sandboxed                                                                                                   |
| everything else                                                                                  | its repr                                                                                                          |

Beside **Files**, the **Variables** tab lists every variable with its shape or value,
most recently changed first; click one to inspect it. Hovering a name in the
editor while the console is idle shows a compact card with the same
information.

**Values next to your code.** After a cell, a selection or the whole file
runs in the Interactive Console, each line that assigns a variable shows what
it now holds, faintly, at the end of the line: `x = data[:, 2]  → (400,)
float64`. Arrays and tensors show shape and dtype (and the device for torch),
a DataFrame shows `rows×cols`, a number shows its value, a string a short
repr, a list or dict its length (`list[400]`), a model its class name and
parameter count. Hover a value for the full summary. The values are the
console's current variables, so a name re-assigned by a later cell updates
everywhere it appears; assignments inside `def` and `class` bodies are not
globals and get nothing. Editing a line hides its value until you run it
again, switching tabs keeps them, and restarting the console clears them all.
Only the Interactive Console feeds this: a fresh-process run with F5 shows
nothing beside the code. Turn it off with ☰ › View › Inline values, "Toggle
Inline Values" in Search all commands, or Settings › Editor › "Show values
beside the code".

**Dataset checks.** When a cell creates or changes a pandas or polars
DataFrame, or a 2-D numpy array with at least 20 rows, a **Dataset check**
card appears after the cell's output: `Dataset check: df · 400 rows × 5
columns`. It lists, in plain words, what could trip up a model:

- **Missing values**, counted per column ("age: 12 missing of 400 (3%)").
- **Class imbalance** on the likely target column (a column named `target`,
  `label`, `y`, `class`, `species`, `survived`, `diagnosis` and the like, or
  a last column with few distinct values): "90% of rows are class 0, so 90%
  accuracy means the model may have learned nothing."
- **Leakage**: a column that matches the target almost exactly (correlation
  ≥ 0.99, or one value per class) "may be the answer in disguise".
- **Features on very different scales**: the widest and narrowest numeric
  columns when they differ by 1000× or more; scaling helps most models.
- **Duplicate rows**, **constant columns**, a column that **looks like an
  ID** (a different whole number in every row), and **text that looks
  numeric** (strings like `"12.5"` that need `pd.to_numeric`).

A clean frame says **No problems found**. **Columns** folds out a table of
type, missing and distinct counts per column. Big frames are checked on their
first 50 000 rows and the card says so; the checks stop after 200 ms so they
never slow a cell down. Each variable is checked once, and again only when
its shape or size changes; at most three new datasets are checked per cell.
**Don't check this variable again** silences one variable for the session.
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
- the last five runs are kept (a setting, up to 20) and overlaid as dashed
  lines you can toggle per run; the strip above the charts lists them.

Add your own regexes under Settings › Run patterns (one capture group for the
number).

**Training problems, in plain words.** While the run streams, SPAWN reads the
curves and, above the charts, says what it sees: validation loss climbing
while training loss keeps falling ("The model started memorizing instead of
learning. The best version was at epoch 13"), a loss that became NaN or
infinite ("The learning rate is probably too high"), a loss sitting at ten
times its lowest value (exploding), a loss that hasn't meaningfully improved
over the second half of a long run, a loss that never moved at all (check the
optimizer step and `requires_grad`), and training accuracy far above
validation accuracy. Each line is marked `likely` or `possible` and worded to
match: "may" means the curves suggest it, not prove it. Click a line to jump
to its chart, where a dashed marker shows the step it refers to; the ×
dismisses it for this run. The checks are deliberately cautious, so nothing
appears in the first few epochs, and a noisy but healthy run stays quiet.
Print `loss: nan` and the value is kept as an event rather than a point, so
the chart stays readable. Turn it off under Settings › Run › "Point out
training problems above the charts".

**Compare two runs.** Every run remembers the code it ran, the interpreter,
the working directory, the final value of each metric and the best validation
value. The runs are saved with the project, so they are still there after a
restart. Press **Compare** in the runs strip, tick two runs, and the Metrics
tab explains the difference in plain sentences: "Learning rate went 0.01 →
0.1. final val_acc dropped 8% (0.91 → 0.84). best val_loss improved: 0.42 at
epoch 9 → 0.31 at epoch 6." Scores and losses are called better or worse;
values that are neither, like the learning rate, just rose or fell. SPAWN finds the settings by looking for simple
`name = value` lines and keyword arguments such as `lr=0.01` in the two
versions of the file, and names the common ones in words (learning rate,
batch size, epochs, dropout, hidden size, weight decay, seed…). Below the
sentences: a table of every final metric for both runs with the change, and a
diff of the code with unchanged lines folded (click "⋯ N unchanged lines" to
unfold). "No code changed between these runs" and "Same result" say so when
nothing moved. Runs from different files can be compared too; a note says
which files. A small dot on a run in the strip means its code differs from
the run before it. Press **Close** to get the charts back. Settings › Run ›
kept runs sets how many runs each project keeps (5 by default, up to 20).

### 6. Read the handout

Click a `.docx` in Files and it opens as a read-only tab in SPAWN's type
and colours: headings, lists, tables, images, emphasis and code-styled
paragraphs. Ctrl+F finds in the document. Text is selectable, so pseudocode
copies straight into your file. Equations from Word's equation editor come
through as plain text; anything the converter skipped is listed in a note at
the top. Undo and Redo are switched off while a handout tab is showing, since
there is nothing in it to undo. Links in a handout do not open.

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
highlighting the line the cursor is on, values beside the code, code help
(on or off, which problems are shown, the parameter popup, downloading
pyright through uv), autosave (off / after a delay / on focus change),
removing spaces at the ends of lines and ending the file with an empty line
when saving, save before run, clear the output on each run, switching to the
Metrics tab, desktop notification when a run finishes while you are
elsewhere, explaining errors in plain words, the folder the program runs in,
run patterns, kept-run count, dataset checks, training-problem notes and the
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

Themes are JSON files. ☰ › View › Theme lists them all; "Where are my
themes?" shows the folder where your own go
(`~/.config/dev.stonetoad.spawn/themes/` on Linux). See `docs/THEMES.md` for
every token, including the CSS or SVG filter layer over the editor.

## Every keyboard shortcut

`Ctrl` is `⌘` on macOS, except tab cycling, which stays Ctrl+Tab because
⌘+Tab switches apps, and Ctrl+Space, which stays Ctrl. All of these are also
in the ☰ menu and in Search all commands (Ctrl+Shift+P), and F1 lists them
inside the app.

### Files and projects

| Key          | Does                                                              |
| ------------ | ----------------------------------------------------------------- |
| Ctrl+N       | New file (named in Files when a project is open)                  |
| Ctrl+O       | Open a file                                                       |
| Ctrl+Shift+O | Open a project                                                    |
| Ctrl+S       | Save                                                              |
| Ctrl+Alt+S   | Save all                                                          |
| Ctrl+W       | Close tab (asks if the file is unsaved)                           |
| Ctrl+P       | Go to file (fuzzy, over the project)                              |
| Ctrl+Shift+F | Find in files                                                     |
| Ctrl+Q       | Quit (asks if anything is unsaved or a program is still running)  |
| F2 / Delete  | In Files: rename / delete the selected entry (delete is for good) |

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

Restart Interactive Console and Run All Cells Above are in ☰ › Console.

### Editor

| Key                   | Does                                                              |
| --------------------- | ----------------------------------------------------------------- |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo                                                       |
| Ctrl+A                | Select all                                                        |
| Ctrl+F                | Find (in the editor, or in an open handout)                       |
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

Drag the divider between the code and the results, or beside Files, to resize;
double-click it to reset. Files also has a collapse chevron in its header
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
  item to check again; the console item to show variables (or restart after an
  error); **Code help** to restart it or set it up; the project name to open
  another; Ln/Col to go to a line; the theme name to choose a theme. **Memory**
  shows how much of the machine's memory is in use.
- **Results header:** the Output / Metrics / Check tabs; the face (or a dot)
  showing idle, running, finished or error; the file name, with the exact
  command, folder and exit code on hover; the elapsed time; Clear (the bin
  icon, on the Output tab); a ⋯ menu with find, copy, save, wrap, times and
  clear; a button that moves the results beside or below the code; and one
  that hides them. Run / Stop and Check are in the top bar.
- **Charts:** hover for a crosshair with every line's value at that step;
  auto / full / log per chart; checkboxes in the legend toggle previous runs.
- **Confusion matrix:** click a cell to list the sample indices in it, with
  "copy as list".
- **Figures:** click to toggle natural size; right-click to copy or save.
- **Menus:** File, Edit, Run, Console, View (themes live here) and Help are
  all under the ☰ button at the top left. macOS also keeps a small system
  menu bar.

## Try it

**Try an example** on the start page copies nine beginner programs to
`Documents/SPAWN Examples` and opens the first:

| File                             | Shows                                          |
| -------------------------------- | ---------------------------------------------- |
| `01_hello.py`                    | `print()` and the Run button                   |
| `02_variables.py`                | variables                                      |
| `03_input.py`                    | answering `input()` in the results             |
| `04_if_else.py`, `05_loops.py`   | decisions and loops                            |
| `06_lists.py`, `07_functions.py` | lists and functions                            |
| `08_guessing_game.py`            | a small game that puts them together           |
| `09_fix_the_mistake.py`          | an error on purpose, and how SPAWN explains it |

The data and machine-learning tour is in the subfolder
`more (data and machine learning)`. It needs packages a first-week learner
will not have yet:

| File                                      | Shows                                                                                   |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `main.py`                                 | `input()` inside SPAWN                                                                  |
| `train.py`                                | live loss and accuracy curves, pure Python                                              |
| `overfit.py`                              | `loss` vs `val_loss` with the gap shaded, a spike kept off-scale, one-off prints listed |
| `renderers.py`                            | Shift+Enter cells: dict → table, confusion matrix, image grids, array card              |
| `dataframe.py`                            | a pandas table in the Interactive Console (needs pandas in the interpreter)             |
| `torch_train.py`                          | torch version and device in the status bar (needs torch)                                |
| `tensor_shapes.py`                        | a shape-mismatch error with clickable frames                                            |
| `progress.py`                             | carriage-return bars                                                                    |
| `error.py`, `syntax_error.py`, `flood.py` | tracebacks and a 20,000-line flood                                                      |

The Word handout `assignment.docx` is in the repository's `examples/tour`
folder but is not copied with the examples.

## Not yet

- Debugger with breakpoints and stepping (Phase 4).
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
