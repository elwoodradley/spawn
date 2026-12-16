# 1. Count the empty cells
#
# fruit.csv is a small table of apples and oranges: an id, a weight, a
# width, a colour from 0 (green) to 1 (deep orange), and the kind of fruit.
# Like most real data it has gaps and mistakes in it.
#
# Before you run this: click fruit.csv in Files to open it in a tab.
# A CSV file is plain text. Each line is one row, and commas separate the
# columns. Two commas with nothing between them are an empty cell.
# Guess which column has the most empty cells.
#
# My guess:

# csv comes with Python. It splits each line at the commas for you.
import csv

rows = 0
empty = {}  # a dict: column name -> how many empty cells so far

# "fruit.csv" with no folder in front means: the file next to this program.
with open("fruit.csv", newline="") as file:
    # DictReader gives each row as a dict, such as
    # {"id": "F028", "weight_g": "168", ..., "kind": "orange"}
    for row in csv.DictReader(file):
        rows = rows + 1
        for column in row:
            if column not in empty:
                empty[column] = 0
            if row[column] == "":
                empty[column] = empty[column] + 1

print(f"{rows} rows")
for column in empty:
    print(f"{column}: {empty[column]} empty")

# Was your guess right?
#
# Notice that every value in a CSV file arrives as text: the weight "168"
# is the characters 1, 6 and 8, not a number, until you turn it into one
# with float(). An empty cell arrives as "", the empty text.
#
# Try this: one weight is not empty, but it is not a number either.
# Add these two lines inside the loop, straight after "rows = rows + 1"
# and with the same indent, to print every weight that is not made of
# digits:
#
#         if not row["weight_g"].isdigit():
#             print(row["id"], "has the weight", row["weight_g"])
#
# The rows with an empty weight are printed too. Which row is the odd one
# out? Remember it for exercise 2.
