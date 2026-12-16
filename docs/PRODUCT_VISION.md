# SPAWN product vision

**Write Python and see what it does.**

SPAWN is a free, open-source, lightweight Python IDE for students going from
their first programs through data science, machine learning and AI coursework.

It grew out of one student's experience: assignments that arrive as Word
handouts and are hard to read beside the code, editors that offer to write the
answer, and results that open in another window. SPAWN exists to take that
friction away and leave the learning where it was.

## Who it is for

A student who is learning to program in Python and will soon, or already does,
load a dataset and train a model. They get an assignment as a `.docx` and a
starter `.py`. They should be able to read the assignment, write the code, run
it, understand the errors, inspect the data, train the model and check their
work before handing it in, all inside SPAWN.

The typical reader of an error message in SPAWN can write a loop and has not
yet trained a model. Wording, defaults and layout are chosen for that person.
Practitioners are welcome, and nothing is hidden from them, but they are not
who decides a design question.

## Principles

1. **No AI in the IDE.** No generative completions, no predicted next line, no
   chat, no generated solutions, no inference services and no language models,
   local or remote. Conventional code help stays: pyright over LSP, which the
   student turns on and controls, and which completes names that exist instead
   of writing code that does not.
2. **One window.** Running, answering `input()`, plots, debugging, inspecting
   values and reading the handout all happen in the SPAWN window. Nothing opens
   a terminal or a separate figure window.
3. **Normal Python.** Plain `.py` files and ordinary interpreters. No notebook
   format, no hidden transformation of the student's code, and no extra
   packages required in the student's environment for SPAWN's own features. A
   program that runs in SPAWN runs the same way from a terminal.
4. **Real tracebacks and standard vocabulary.** The actual traceback is always
   shown. Explanations sit beside it, never in place of it. The interface uses
   the terms a student meets in course material and other editors (Run,
   Interactive Console, Variables, Traceback), so what they learn here carries
   over.
5. **Observations are kept apart from guesses.** "Validation loss rose for five
   epochs while training loss fell" is an observation. "This can indicate
   overfitting" is an interpretation, and it is worded and marked as one. Every
   such note comes from a fixed, hand-written rule that runs on the student's
   machine: deterministic, local and readable in the source. SPAWN never
   silently solves an assignment or rewrites an algorithm.
6. **The whole experience is themed.** Editor, menus, dialogs, output, tables,
   charts and handouts follow one theme. The character and the frog identity
   stay, and they come from design, not from invented words. The default
   interface stays approachable: a first-week student should not have to
   dismiss anything to write and run a program.
7. **Free, local and private.** MIT license. No accounts, no subscriptions, no
   telemetry. Nothing the student writes or runs is sent anywhere.
8. **Small and responsive.** A Tauri app of a few megabytes that starts quickly
   and stays usable while a program floods the output. Every new dependency has
   to be justified by size, start-up time and memory, and by what the student
   gets for it. Working features are improved in place; broad rewrites are
   avoided.

## What SPAWN deliberately does not do

These are deferred on purpose. Each could be good software. None of them
helps the student described above more than the work it would displace.

- Git integration (status, commit, push, pull).
- A separate Tests panel. Tests are reported inside Check.
- A full package manager or package browser. Installing a missing package from
  an error card, into the project's own environment, stays.
- More built-in themes. Themes are data files; anyone can add their own.
- An extension marketplace or plugin system.
- Remote execution, SSH and remote kernels.
- Proprietary notebook formats.
- Cloud sync and accounts of any kind.
- Major rewrites of the architecture.
- Parity with VS Code or PyCharm in language intelligence or debugging depth.
- Points, levels, streaks or any other game layer on top of learning.

## How decisions are judged

One question settles most design arguments:

> Does this reduce tool friction while leaving the thinking to the student?

A feature that removes a chore (finding the terminal, decoding which Python
ran, reading a handout in a clashing window) passes. A feature that does the
reasoning for the student (writing the loop, choosing the fix, declaring the
cause of a result) fails, however helpful it looks.

When the answer is unclear, these tie-breakers apply in order:

1. Would a student be misled? A wrong or over-confident statement is worse
   than no statement.
2. Does it still work as plain Python outside SPAWN?
3. Can a first-week student ignore it without cost?
4. Is it worth its size, its dependencies and its maintenance?
