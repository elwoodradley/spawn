# Contributing to SPAWN

The goal is that you can contribute without asking the maintainer anything.
If something here is missing or wrong, that is a bug: open an issue or fix it.

## Prerequisites

Everywhere: [rustup](https://rustup.rs) (stable toolchain), Node 22 or newer,
and [uv](https://docs.astral.sh/uv/) for Python environments.

### Arch Linux

```
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool rustup
rustup default stable
```

### Debian and Ubuntu

```
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

### macOS

Xcode command line tools: `xcode-select --install`.

### Windows

Visual Studio Build Tools with the C++ workload, and the WebView2 runtime
(already present on Windows 10 and 11).

The authoritative list is the
[Tauri prerequisites page](https://v2.tauri.app/start/prerequisites/).

## Dev loop

```
npm install
npm run tauri dev
```

The first Rust build takes a few minutes; later ones are incremental. Vite
hot-reloads the frontend; Rust changes rebuild and relaunch the window.

Before you push:

```
npm run check
```

That runs, in order: eslint, tsc, vitest, clippy (warnings are errors), rustfmt
check, cargo test. Individual pieces: `npm run lint`, `npm test`,
`npm run rust:lint`, `npm run rust:test`. Format with `npm run fmt` and
`cargo fmt --manifest-path src-tauri/Cargo.toml`.

The docs use plain commands. No bash heredocs anywhere, because the maintainer
lives in fish.

### The console tests

The Interactive Console's Python side (`src-tauri/src/pool/pool.py` and
`pool_health.py`) has its own end-to-end test. It is not part of
`npm run check` and CI does not run it, so run it yourself whenever you touch
either file:

```
python3 src-tauri/src/pool/pool_test.py <python>
```

`<python>` is the full path of the interpreter to test against, for example
`.venv/bin/python`. The script starts `pool.py` under that interpreter, talks
to it over a local socket the way SPAWN does, prints each check and exits
non-zero if one fails. The table, array, figure and dataset checks need
numpy, pandas and matplotlib in that interpreter and are skipped without
them. Run it twice: once with those packages, and once with a bare Python
3.9, the oldest version SPAWN supports. `pool.py` must stay standard library
only.

### The example tests

`examples/run_examples.py` runs every bundled example and checks the numbers
that the comments in `examples/first_model` quote. Like the console tests,
it is not part of `npm run check` and CI does not run it. Run it yourself
whenever you change anything under `examples/`:

```
python3 examples/run_examples.py <python> [<python> ...]
```

Each `<python>` is the full path of an interpreter to test with. With no
argument it uses the interpreter running the script. Give it two: the oldest
Python SPAWN supports (3.9, with no packages) and the newest one you have
with pandas installed, for example:

```
python3 examples/run_examples.py /usr/bin/python3 .venv/bin/python
```

For each interpreter the script copies `examples/` to a temporary folder and
runs every `.py` file from its own folder, with `time.sleep` switched off.
It answers `input()` for the files that ask, and expects the error from the
files that fail on purpose. A file whose package (pandas, numpy or torch) is
not installed in that interpreter is skipped, and the script says so; for a
skipped file it only checks that the file is valid Python for that version.
It also checks that `examples/first_model/make_fruit.py` still writes the
`fruit.csv` in the repository, and that the numbers the exercises quote
(for example `epoch 60/60 loss: 0.1674 acc: 0.953`) still come out and are
still quoted. It prints one line per check, then a total such as
"112 passed, 0 failed, 7 skipped", and exits non-zero if any check failed.

The script uses the standard library only and must keep running on Python
3.9. If you change an exercise so that a quoted number changes, change the
comment and the script together.

`src/app/examples.ts` decides which files are copied to the student.
`make_fruit.py` and `run_examples.py` are tools for contributors and are not
copied.

## Terminology

User-facing text uses standard Python and IDE terms, the ones a student meets
in course material, documentation and other editors: **Project** (the folder
SPAWN has open), **Session** (what is restored on launch), **Python
Interpreter** / **Select Python Interpreter**, **Interactive Console** (the
persistent kernel), **Run** / **Run File** / **Run Cell** / **Run Selection**,
**Error** / **Traceback**, **Variables** pane, **Metrics** tab. The parts of the
window have plain names too: **Files** (the list of files in the project), the
**results** (with the Output, Metrics and Check tabs), **Code help** (what
pyright provides). Do not invent
names for things that already have one. The app itself is called SPAWN; its
personality comes from design, not vocabulary.

Some internal identifiers still carry older names from before this rule:
`src/brood/` (project tree), `src/pool/` (Interactive Console), `src/spawn/`
(run controller), `clutch.ts` (session), `croak.ts` (traceback parsing),
command ids such as `brood.open`, and the CSS variable `--sp-color-croak`.
Leave them until a deliberate migration; never let them leak into UI strings.
New code uses conventional names.

`src/app/terminology.test.ts` enforces this. It scans every string literal
and piece of JSX text under `src/` for the retired words (brood, clutch,
pool, metamorphosis, croak, spawn as a verb) and fails `npm test` when one
would reach a user. Every user-visible string must pass it. If a string
legitimately contains one of the words and is never shown (a command id, a
settings key), add a narrow pattern to the test's `ALLOWED` list; do not
loosen the scan.

## Observations and guesses

SPAWN tells students things about their code, data and training runs. Some
of those are facts SPAWN read off the screen or the disk. Others are
interpretations. A student must be able to tell which is which, so they are
worded differently. This applies to every note, card, caption and tooltip.

1. **Observation first.** Say what was seen and where, with the numbers:
   "Validation loss was lowest at epoch 13 and has risen over the 5 epochs
   since, while training loss kept falling."
2. **Possibility second.** Say what it can mean, as a possibility: "This can
   indicate overfitting." Use "can", "may" or "possible". Never state a
   cause as a fact; SPAWN sees printed numbers, not the model.
3. **Claim only what there is evidence for.** A lowest point on a curve is
   not a saved checkpoint. A square array of whole numbers is not
   necessarily a confusion matrix.
4. **Offer a guess as a choice.** When SPAWN has to assume something (which
   column is the target, whether an array is a confusion matrix or a batch
   of images), show the neutral view by default or label the assumption as a
   guess with its reason, and give the student a control to change it:
   "View as confusion matrix", the "Target column" list.
5. **Say where a result came from and what it leaves out.** A dataset card
   names the cell and time it describes. A kept run says it holds the file
   that ran and not its imports, data or packages. Check says what a passing
   check does not show.

Keep the words pure and tested: `src/spawn/healthText.ts`,
`src/output/rich/views.ts`, `src/dataset/describe.ts`,
`src/check/model.ts` and `src/spawn/environmentDiff.ts` are the patterns to
follow. Everything stays a fixed rule that runs locally. No model writes or
chooses these sentences.

## Evidence

When you report that something works, say how you know. SPAWN's records keep
five kinds of evidence apart, and a pull request should too:

- **automated test**: a named test that fails without the change;
- **seen in the running app**: you did it by hand in a built app, on a named
  operating system;
- **source inspection**: you read the code and it should work;
- **pending verification**: believed done, hands-on check still to do;
- **unresolved**: known not to work, or not known.

A count of passing tests is not hands-on evidence, and the two are recorded
separately. Unit tests do not show that a gesture feels right, that a pane
lays out on WebKitGTK, or that the Trash works on Windows. List what you
tried by hand, and on which system, apart from the test results. Leave what
you could not try as "pending verification" with the steps someone else can
follow. [docs/PHASE1_CHECKLIST.md](docs/PHASE1_CHECKLIST.md) and
[docs/PHASE2_CHECKLIST.md](docs/PHASE2_CHECKLIST.md) are the worked
examples, and `POLISH_AUDIT.md` uses the same separation for its entries.

## Conventions

### Commits

[Conventional commits](https://www.conventionalcommits.org/). The changelog is
generated from them by git-cliff, so the subject line is user-facing text.

Types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `chore`, `ci`,
`build`, `style`.

Scopes: `run`, `console`, `project`, `session`, `editor`, `output`, `env`,
`lsp`, `tests`, `git`, `viewer`, `theme`, `rust`, `ci`, `docs`. Older scopes
(`spawn`, `pool`, `brood`, `clutch`) remain valid for history and for code
that still lives in those modules.

```
feat(output): link traceback frames to file and line
fix(rust): keep incomplete UTF-8 tail between pipe reads
feat(console): render polars DataFrames as tables
```

Never hand-edit `CHANGELOG.md`. Run `npm run changelog` (needs
[git-cliff](https://git-cliff.org)) to regenerate it; the release workflow does
this automatically.

### Code

- TypeScript: no `any`. ESLint enforces it, along with no floating promises
  and inline type imports.
- Rust: no `unwrap()` or `expect()` outside `#[cfg(test)]`. Clippy denies
  them, plus `panic!` and `dbg!`. Recover or return an `Error`.
- Files stay around 300 lines. If a file must be longer, say why in the PR.
- Modules have one direction of dependency. Almost all `@tauri-apps/*`
  imports are in `src/ipc`; the exceptions are `src/app/App.tsx`,
  `src/app/window.ts`, `src/app/examples.ts`, `src/spawn/controller.ts`,
  `src/pool/live.ts` and `src/theme/store.ts`. New code goes through
  `src/ipc`. `src/ui` knows nothing about Tauri. `src/theme`
  depends only on its schema. See
  [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- CSS: every colour and font is a `--sp-*` token written by the theme system.
  No colour or font literals in stylesheets under `src/`. Use the tokens for
  spacing and radius too wherever one fits.
- Tests ship with the feature, not after. Vitest for `src/`, `cargo test` for
  `src-tauri/`. Pure logic (output parsing, tree model, theme tokens) is tested
  directly; keep the Tauri runtime out of tests by going through `src/ipc`
  wrappers that tests can mock.

### Adding a command

Every user action is a command in the registry (`src/app/commands.ts`).
Buttons, menus, the palette and keybindings all go through `runCommand`.

1. Register it with a stable dotted id, a palette title, an optional chord
   (`Mod-S`, `Shift-F5`; `Mod` is Ctrl on Linux/Windows, Cmd on macOS) and
   optionally `enabled`.
2. Register it once at startup next to its module's other commands.
3. Add a test if the `run` function has logic worth testing; the registry and
   chord parser are already covered.
4. Document it. A new gesture needs a keyboard alternative, and both go in
   `docs/GUIDE.md` (the section for the feature and the shortcut tables).

### Adding a built-in theme

1. Write `themes/<name>.json` following [docs/THEMES.md](docs/THEMES.md).
2. Nothing to register: every file in `themes/` is picked up
   (`src/theme/builtin.ts` globs the folder).
3. Run `npm test`. The theme suite validates every shipped theme and checks
   that each syntax key has a colour, and `contrast.test.ts` checks that it
   is readable.

### Adding a Tauri command (Rust side)

See "Adding a backend command" in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Both sides change: the Rust
function and handler list, and a typed wrapper under `src/ipc`.

## Pull requests

Use the template. Keep PRs to one phase and one scope where possible. CI runs
lint, tests and a build on Linux, macOS and Windows; all must pass.
