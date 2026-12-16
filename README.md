# SPAWN

A small, fast Python IDE for students working through Python, data science,
machine learning and AI coursework, and for anyone who wants to see what their
Python is doing. By [Stone Toad](https://github.com/elwoodradley).

SPAWN runs your code inside the IDE. Output, tracebacks, and `input()` prompts
all land in a results panel beside the code (or below it; you can move or hide
it), never in a separate terminal. An
Interactive Console (a Python that stays open and remembers your variables)
lets you load a dataset once and try things on it without reloading. Plain
`.py` files, no notebook format. No AI features: you write the code, SPAWN
makes what it does visible.

Run and the Interactive Console are different on purpose. Run (F5) starts a
fresh Python every time, so it shows whether the file works on its own. The
Interactive Console keeps your variables between cells, and it is where
tables, array cards and values beside the code appear.

Built with Tauri v2 (Rust host, web frontend), SolidJS, and CodeMirror 6.
The installed Mac app is under 6 MB.

**Status: 0.1, not yet released.** There are no downloads yet; build it from
source (see [Install](#install)). A draft of the first release exists and has
not been published. Used daily on Linux (Omarchy); macOS and
Windows have had less hands-on use, so please
[open an issue](https://github.com/elwoodradley/spawn/issues) for anything
that misbehaves there.

## First look

The start page has **New file** and **Open a project** (a folder of your own
code). Under the heading **Try an example** it offers two sets of examples:

- **Python basics**: nine short programs, from Hello onwards.
- **My first model**: five exercises that look at a small table, fix it and
  train a model on it. Two of the five need pandas; the others need nothing.

Both are copied to `Documents/SPAWN Examples`, so you can change and break
them freely. A third set, one small program per SPAWN feature, is copied to
the `feature tour` folder beside them. Below the examples is a list of what
you had open recently.

In the Output tab, every block of results starts with a line that says where
it came from: `Run · fresh Python · train.py`, or
`Cell · lines 12 to 20 · the console remembers variables`.

One bar runs across the top of the window: the ☰ button holds every menu,
**Files** shows or hides the list of files in the project, then come the open
files as tabs, and **Run** (it becomes **Stop** while a program runs) and
**Check**. The results sit beside the code in a wide window and below it in a
narrow one. A small face in the results header shows whether the program is
idle, running, finished, or ended with an error.

## What it does

| Feature                 | What it does                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run with live output    | F5 runs a file; what it prints and its `input()` questions stream into the results panel. Traceback lines in your own files link to file and line. Runs from the file's own folder.                                                                                                                                                                                   |
| Interactive Console     | Python that stays open. Shift+Enter runs a `# %%` cell, Alt+Enter a selection, and variables are remembered between them. Bare values echo. Variables pane. Each cell shows whether it ran, failed, or was edited since it ran, and results from edited code are marked. Restart and Run All starts again from nothing. No extra packages needed in your environment. |
| Inline plots and tables | matplotlib and seaborn figures in the results on the theme's colours, from Run and from the Interactive Console. In the console only: a scrollable DataFrame table that keeps the real row labels, an array card with stats and a heatmap, and a confusion matrix or image grid offered as "View as" when the array could be one.                                     |
| Values beside your code | After a console run, a faint label shows what a variable holds in the console now: `x = data[:, 2]  → (400,) float64`. Each name is labelled once, and not at all where SPAWN cannot be sure.                                                                                                                                                                         |
| Metrics tab             | Live loss and metric curves, progress, ETA and iteration rate parsed from what your script prints (tqdm, `loss: 0.234`, `Train Loss: 0.52 \| Val Loss: 0.61`, `Accuracy: 92.5%`, `Epoch [1/10]`, or your own pattern).                                                                                                                                                |
| Training notes          | Notes above the charts when validation loss starts rising, loss turns NaN or grows many times over, or training stalls, with a marker on the chart. Each note says what the numbers did first and what that can mean second.                                                                                                                                          |
| Compare runs            | The last five runs of a project are kept (a setting, up to 20), each with a copy of the saved file Python ran. Pick two and read "Learning rate went 0.01 → 0.1, final val_acc dropped from 0.91 to 0.84 (7 percentage points)", with the metric table, the code diff, and a note when the Python or the folder differed.                                             |
| Error cards             | Under a traceback, what went wrong in plain words for the errors beginners hit most, with a fix button where one exists (install a missing package into the project's `.venv`).                                                                                                                                                                                       |
| Dataset checks          | A new DataFrame gets a short report: missing values, possible class imbalance, possible leakage, features on very different scales. The target column is a guess you can change, and "Check again" checks the data after a fix.                                                                                                                                       |
| Check before submitting | F6 runs the file from a fresh start, checks the Python version, every file path it opens, and your tests, and ends in a green or red checklist. Skipped tests are reported as skipped, and the result says what a passing check does not show.                                                                                                                        |
| Code help               | pyright over LSP (optional): suggestions as you type, problems at Essential / Standard / Strict, hover docs plus the live value, go-to-definition, references, rename in one file.                                                                                                                                                                                    |
| Python environments     | Finds the project's `.venv`, uv and Homebrew Pythons before the system one, warns when you are on the system Python, and creates a project environment in one click (with uv, or Python's own venv).                                                                                                                                                                  |
| Handouts                | Open a `.docx` assignment in a tab, or pin it on the left of your code with Pin Handout. It has its own find and zoom.                                                                                                                                                                                                                                                |
| Editing aids            | The status bar shows the length of the current line (`Ln 12, Col 5 · 83 chars`), with an optional line length reference. Click a line number to select the line, drag for more, double-click for the whole Python block.                                                                                                                                              |
| Theming as data         | Every colour, font, spacing and radius is a token in a JSON file. Editor, chrome, output and plots theme together.                                                                                                                                                                                                                                                    |

Every notice is a fixed, hand-written rule that runs on your machine. Nothing
is sent anywhere. There is no debugger yet. One is proposed and not built:
the [roadmap](docs/ROADMAP.md) has one Now / Next / Later list that says what
ships, what is proposed and what is deferred.

## Everyday features

Everything is a command: reachable from the ☰ menu at the top left, from
"Search all commands" (Ctrl+Shift+P), or with a key. The most used ones:

| Key                   | Does                                                                   |
| --------------------- | ---------------------------------------------------------------------- |
| F5 / Ctrl+Enter       | Run the current file; Shift+F5 stops it                                |
| F6                    | Check the current file before submitting                               |
| Ctrl+I                | Jump to the answer box when the program asks a question with `input()` |
| Ctrl+P                | Go to file (fuzzy, over the whole project)                             |
| Ctrl+Shift+F          | Find in files                                                          |
| Ctrl+L / Ctrl+Shift+B | Select the line / select the Python block around the cursor            |
| Ctrl+O / Ctrl+Shift+O | Open a file / open a project                                           |
| Ctrl+,                | Settings: fonts, sizes, zoom, editor, run, patterns                    |
| Ctrl+= / Ctrl+-       | Zoom in / out; Ctrl+0 resets                                           |
| Ctrl+Tab              | Cycle tabs (most recent first); Ctrl+1..9 jump                         |
| Ctrl+B / Ctrl+J       | Show or hide Files / show or hide the results                          |
| Ctrl+Alt+J / K        | Results bigger / smaller; Ctrl+Shift+J as big as possible              |
| Alt+Z                 | Word wrap                                                              |
| F1                    | Every shortcut                                                         |

Also: open a `.docx` handout in a tab, or pin it beside your code (headings, lists, tables, images and code blocks, with find and zoom), drag the line between the code and the results (or beside Files or a pinned handout) to resize, or focus it and use the arrow keys, double-click it to reset; Delete in Files moves to the Trash on macOS and Linux; move the results beside or below the code, or hide them; drag a folder or files onto the window, drag tabs to reorder, right-click
files and tabs and the results, autosave (off, after a delay, or on focus
change), find inside the output, save the output to a file, a time beside each
line, desktop notification when a run finishes while you are elsewhere, and the
window remembers its size and position. On Omarchy an extra theme named Omarchy
follows the system theme, and on tiling window managers (Hyprland, Sway, niri,
river) the title bar is hidden.

## Install

There is no download yet. The only way to install SPAWN today is to build it
from source. It takes a few commands and a few minutes.
Package recipes for Arch and Omarchy are ready in `packaging/aur` and will be
published with the first release.

You need, on every system:

- [Rust](https://rustup.rs) (installed with rustup, stable toolchain)
- [Node](https://nodejs.org) 22 or newer
- Python 3.9 or newer, to run your programs. [uv](https://docs.astral.sh/uv/)
  is recommended and lets SPAWN create a project environment for you.

### Omarchy and Arch Linux

Install the build packages and pick the stable Rust toolchain:

```
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool rustup
rustup default stable
```

Then get the code, build it and put it in your launcher (no root needed):

```
git clone https://github.com/elwoodradley/spawn
cd spawn
npm install && npm run install:linux
```

That installs `~/.local/bin/spawn`, a desktop entry, and the icon. Remove it
again with `bash scripts/install-linux.sh --uninstall`. Other Linux systems
work the same way; the packages for Debian and Ubuntu are in
[CONTRIBUTING.md](CONTRIBUTING.md).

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

### Windows

Install the Visual Studio Build Tools with the C++ workload, rustup and Node,
then run the same four commands as on macOS. The installer is written under
`src-tauri/target/release/bundle/`.

### Code help (optional)

Suggestions as you type and problem underlines need a helper program called
pyright. SPAWN works without it. The first time you open a Python file a
notice above the editor offers to run pyright through uv. To install it
yourself:

```
uv tool install pyright
```

or `brew install pyright` on macOS, or `sudo pacman -S pyright` on Arch.

### The icon

The icon lives in `app-icon.svg`; `npm run icons` regenerates every platform
size from it.

### Linux: the title bar

On Hyprland, Sway, niri and river SPAWN hides its title bar, because the
window manager places and closes windows itself. `SPAWN_TITLEBAR=1 spawn`
keeps it; `SPAWN_TITLEBAR=0 spawn` hides it on any desktop.

### Linux and a blank window

SPAWN renders through WebKitGTK on Linux. On some Wayland + GPU driver
combinations (NVIDIA most often) WebKitGTK paints a blank window. If that
happens, launch with:

```
SPAWN_SAFE_RENDER=1 spawn
```

SPAWN translates that into the documented WebKitGTK workaround before the
window is created. It is not forced on everyone because it disables a faster
rendering path.

## Quick start (developers)

You need Rust (via rustup), Node 22 or newer, and uv. Platform packages are
listed in [CONTRIBUTING.md](CONTRIBUTING.md).

```
git clone https://github.com/elwoodradley/spawn
cd spawn
npm install
npm run tauri dev
```

Before opening a pull request:

```
npm run check
```

That runs eslint, tsc, vitest, clippy, rustfmt and cargo test.

## Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md): setup, conventions, how to add things.
- [docs/GUIDE.md](docs/GUIDE.md): what SPAWN is, how to use it, every shortcut.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit.
- [docs/PRODUCT_VISION.md](docs/PRODUCT_VISION.md): who SPAWN is for and the principles that decide design questions.
- [docs/ROADMAP.md](docs/ROADMAP.md): Now / Next / Later, then the older implementation plan as history.
- [docs/PHASE1_CHECKLIST.md](docs/PHASE1_CHECKLIST.md): what Phase 1 changed and how each item was verified.
- [docs/PHASE2_PROPOSAL.md](docs/PHASE2_PROPOSAL.md): proposed next work, including the debugger. Not built.
- [docs/THEMES.md](docs/THEMES.md): writing a theme file.
- [docs/RESEARCH.md](docs/RESEARCH.md): what people complain about in other IDEs and what SPAWN does about it.

## How it was made

SPAWN is designed, directed and tested by Stone Toad. The code is written
with Claude, Anthropic's AI model, and every commit says so in a
`Co-Authored-By` line. The app itself contains no AI features.

## License

MIT. See [LICENSE](LICENSE).
