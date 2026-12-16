# tour

A small project to try SPAWN with. Open this folder, pick a file, press F5.

| File               | Shows                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| `main.py`          | `input()` works inside SPAWN; type your answer in the box beside the question.                                 |
| `assignment.docx`  | A sample Word handout for trying the reader and Pin Handout. Not a complete assignment, see below.             |
| `renderers.py`     | Shift+Enter cells: dict → table, confusion matrix, image grids.                                                |
| `train.py`         | Live loss and accuracy curves in the Metrics tab, pure Python.                                                 |
| `overfit.py`       | loss vs val_loss on one chart with the gap shaded; a spike kept off-scale; one-off prints listed, not charted. |
| `torch_train.py`   | Same with PyTorch, plus torch version and device in the bar.                                                   |
| `tensor_shapes.py` | A shape-mismatch error with clickable traceback frames.                                                        |
| `dataframe.py`     | A pandas DataFrame: text under F5, a real table in the Interactive Console.                                    |
| `progress.py`      | Carriage-return progress bars render in place.                                                                 |
| `error.py`         | A plain traceback.                                                                                             |
| `syntax_error.py`  | A SyntaxError report.                                                                                          |
| `flood.py`         | 20,000 lines fast; the panel stays responsive.                                                                 |

## About `assignment.docx`

`assignment.docx` is a sample handout (a Sudoku assignment). It is here so
you can try reading a Word document in SPAWN: open it, search it, zoom it,
and press **Pin Handout** to keep it beside a `.py` file.

It is not a complete assignment. There is no starter code, there are no
puzzle files and there are no tests to go with it, so the task it describes
cannot be done or checked from this folder.

**Try an example** on the start page copies the `.py` files and this
`README.md` to `Documents/SPAWN Examples/more (data and machine learning)`.
It does not copy `assignment.docx`. To open the handout, open this folder
(`examples/tour` in a copy of the repository) as a project and click
`assignment.docx` in Files.

## Packages

To use torch or pandas here, create an environment in this folder:

```
uv init --bare
uv add torch pandas numpy
```

then choose the `.venv` interpreter with Select Python Interpreter in the status bar.
