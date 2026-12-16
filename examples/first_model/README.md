# My first model

Five short exercises that take one small table from a text file to a trained
model, and then ask what the model's numbers mean. Each file is an ordinary
Python program. Open one, read the comments at the top, and run it with F5.

Do them in order:

| File                     | Needs   | What you do                                                              |
| ------------------------ | ------- | ------------------------------------------------------------------------ |
| `1_count_empty_cells.py` | nothing | Read `fruit.csv` with a loop and count the empty cells in each column.   |
| `2_inspect_and_fix.py`   | pandas  | Load the same table with pandas, read SPAWN's dataset check, fix things. |
| `3_train_and_inspect.py` | pandas  | Train a small model on the table and list the fruits it got wrong.       |
| `4_learning_rate.py`     | nothing | Change one number, predict what happens, and compare the two runs.       |
| `5_held_out.py`          | nothing | Measure the model on points it did not learn from.                       |

`fruit.csv` is the data for exercises 1 to 3: 121 rows of apples and oranges,
with an id, a weight, a width, a colour from 0 (green) to 1 (deep orange) and
the kind of fruit. The numbers are made up, and the gaps and mistakes in it
are there on purpose. Click it in Files to read it.

## How the exercises work

The questions are comments in the files. Most ask you to guess what will
happen **before** you run something, and leave a line to write your guess on.
Write it down. Being wrong and seeing why is the point. Nothing checks your
answers or keeps count.

Exercise 2 is in cells: parts that start with `# %%`. Click inside a cell
and press Shift+Enter to run only that cell.

## If pandas is missing

Exercises 2 and 3 start with `import pandas`. If pandas is not installed,
Python stops with `ModuleNotFoundError`. SPAWN explains the error and offers
to install pandas for you. Then run the file again.

## These files are yours

They are copies. Change them, break them, and run them as often as you like.
Choosing **My first model** on the start page again brings back a file you
deleted. It never replaces a file that is still there, so your changes and
your answers are safe.

Every file also runs without SPAWN: `python 1_count_empty_cells.py` in a
terminal, from this folder.
