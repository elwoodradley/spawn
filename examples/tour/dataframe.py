"""Build a small DataFrame and print it. Needs pandas.

If pandas is not installed, the import fails with ModuleNotFoundError, and
SPAWN's error card offers to install it.

Under F5 this prints the repr. Run it in the Interactive Console (Ctrl+Shift+F5) and
the bare `df` at the end opens a real scrollable table with dtypes, shape,
nulls and stats.
"""

import random

import pandas as pd

random.seed(1)
rows = [
    {
        "epoch": i,
        "loss": round(1.0 / (i + 1) + random.random() * 0.05, 4),
        "acc": round(min(0.99, 0.5 + i * 0.03), 3),
        "lr": 1e-3 if i < 10 else 1e-4,
        "note": None if i % 4 else "checkpoint",
    }
    for i in range(1, 21)
]
df = pd.DataFrame(rows)
print(df.shape)
print(df.dtypes)
print(df.describe())
print(df.tail())

df  # bare value: the Interactive Console renders it as a table
