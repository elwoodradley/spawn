# 2. Inspect the table and fix it
#
# This file is in three parts, called cells. A line that starts with # %%
# begins a new cell. Click inside a cell and press Shift+Enter: only that
# cell runs, in the Interactive Console. The console remembers df from one
# cell to the next, so you load the table once and then work on it.
# Run the cells in order, one at a time, and read the results after each.
#
# This needs pandas. If pandas is not installed, Python stops with
# ModuleNotFoundError. That is a normal error, not a broken example:
# SPAWN explains it and offers to install pandas for you.

# %% 1. Load the table and look at it
import pandas as pd

df = pd.read_csv("fruit.csv")
print(df.shape)  # (rows, columns)
print(df.isna().sum())  # how many values are missing in each column
df  # a name on a line of its own: the Interactive Console shows the table

# Under the table SPAWN adds a card called "Dataset check: df". Read it.
# Two questions before you run the next cell.
#
# The check says 6 missing in weight_g. Your loop in exercise 1 said 5. Why?
#
# My answer:
#
# The card says "Target (a guess): kind", because kind "has only 3
# distinct values". There are two kinds of fruit. What is the third value?
#
# My answer:

# %% 2. Fix what the text says
# The answers. One weight in the file says n/a, for "not available". That
# cell is not empty, so your loop did not count it. pandas knows that n/a
# means missing and counted it with the 5 empty cells: 6.
# And two rows say Apple with a capital A. To Python, "Apple" and "apple"
# are different text, so the column held apple, Apple and orange.
print(df["kind"].value_counts())

# pandas knows only a few words such as n/a. Had the cell said "unknown",
# the whole column would have stayed text. pd.to_numeric turns a column
# into numbers, and errors="coerce" turns anything that is not a number
# into a missing value. Here pandas has done it already, so this line
# changes nothing. It is the line that makes sure.
df["weight_g"] = pd.to_numeric(df["weight_g"], errors="coerce")
print(df["weight_g"].isna().sum(), "weights missing")

# Make every kind lower case, so Apple becomes apple.
df["kind"] = df["kind"].str.lower()
print(df["kind"].value_counts())

# This cell changed values but not the size of the table, so SPAWN does not
# make a new card. Go back to the "Dataset check: df" card and press
# "Check again". How many distinct values does kind have now?
#
# The card took kind as the target, the column you want to predict. That
# was a guess, and here it is right. When SPAWN guesses wrong, the
# "Target column" list on the card is where you pick the right column.

# %% 3. The missing weights: a choice
# A model cannot learn from a missing number. There are two usual ways out,
# and neither is free.
#
# Choice A, drop: remove the 6 rows that have no weight. You lose 6 fruits,
# along with their width, colour and kind, which were fine.
# Choice B, fill: write a typical weight (the median, the middle one) into
# the 6 gaps. You keep every row, but 6 fruits now have a weight that
# nobody measured.
#
# Before you run this cell: which would you choose here, and why?
#
# My choice:

df = df.dropna(subset=["weight_g"])  # choice A
# df["weight_g"] = df["weight_g"].fillna(df["weight_g"].median())  # choice B

print(df.shape)
print(df.isna().sum())

# Choice A changed the size of the table, so a new "Dataset check: df" card
# appears by itself. What is still on its list? What would you do about it?
#
# Try this: try choice B. Put a # in front of the choice A line and remove
# the # from the start of the choice B line. Then run cells 1 and 2 again
# before this one. Why is that needed? What does df hold right now?
# After choice B the table is the same size, so press "Check again".
#
# Try this: open fruit.csv, change n/a to unknown and save. Run cell 1
# again. What does the card say about weight_g now? Run cell 2 and press
# "Check again". Change the file back when you have seen it.
