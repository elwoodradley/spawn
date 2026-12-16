# Feature tour

Small programs that each show one thing SPAWN does. Pick a file and press F5.
These are for looking around the app. To learn Python or train a first
model, use **Python basics** and **My first model** on the start page.

| File               | Shows                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| `main.py`          | `input()` works inside SPAWN; type your answer in the box beside the question.                        |
| `assignment.docx`  | A sample Word handout for trying the reader and Pin Handout. Not a complete assignment, see below.    |
| `renderers.py`     | Shift+Enter cells: dict → table, confusion matrix, image grids. Needs numpy.                          |
| `train.py`         | Live loss and accuracy curves in the Metrics tab, pure Python.                                        |
| `overfit.py`       | A simulation (formulas, no model): loss vs val_loss on one chart, gap shaded; a spike kept off-scale. |
| `torch_train.py`   | A real training loop with PyTorch, plus torch version and device in the bar. Needs torch.             |
| `tensor_shapes.py` | A shape-mismatch error with clickable traceback frames.                                               |
| `dataframe.py`     | A pandas DataFrame: text under F5, a real table in the Interactive Console. Needs pandas.             |
| `progress.py`      | Carriage-return progress bars render in place.                                                        |
| `error.py`         | A plain traceback.                                                                                    |
| `syntax_error.py`  | A SyntaxError report.                                                                                 |
| `flood.py`         | 20,000 lines fast; the panel stays responsive.                                                        |

## About `assignment.docx`

`assignment.docx` is a sample handout (a Sudoku assignment). It is here so
you can try reading a Word document in SPAWN: open it, search it, zoom it,
and press **Pin Handout** to keep it beside a `.py` file.

It is not a complete assignment. There is no starter code, there are no
puzzle files and there are no tests to go with it, so the task it describes
cannot be done or checked from this folder.

**Try an example** on the start page copies the `.py` files and this
`README.md` to `Documents/SPAWN Examples/feature tour`.
It does not copy `assignment.docx`. To open the handout, open this folder
(`examples/tour` in a copy of the repository) as a project and click
`assignment.docx` in Files.

## Packages

`renderers.py`, `dataframe.py` and `torch_train.py` import numpy, pandas and
torch. If a package is not installed, the run stops with
`ModuleNotFoundError`. That is the real error, and SPAWN's error card offers
to set up the project and install the package. Then run the file again.
