"""Writes fruit.csv, the small messy table the "My first model" examples use.

This file is for people working on SPAWN. It is not copied to the student
with the examples. Run it from this folder to make fruit.csv again:

    python make_fruit.py

The numbers are invented here from a fixed seed, so the file carries no
licence from anywhere else and comes out the same every time. If you change
anything below, run `python examples/run_examples.py` afterwards: the prompts
in the exercises quote counts from this file, and that test checks them.

The table: 120 fruits, apples and oranges, which overlap a little so a
simple classifier gets most rows right and a few wrong.

    id        text like F017, in no particular order
    weight_g  weight in grams
    width_mm  width in millimetres
    colour    0 (green) to 1 (deep orange)
    kind      apple or orange

Problems planted on purpose, each in a different row:

    weight_g  5 empty cells, and 1 cell that says n/a
    width_mm  3 empty cells
    kind      2 rows say Apple with a capital letter, 1 is empty
    one whole row appears twice (so the file has 121 rows of data)
"""

import csv
import os
import random

SEED = 11
FRUITS = 120
COLUMNS = ["id", "weight_g", "width_mm", "colour", "kind"]


def clip(value, low, high):
    return max(low, min(high, value))


def make_rows(rng):
    rows = []
    for i in range(FRUITS):
        kind = "apple" if i < FRUITS // 2 else "orange"
        if kind == "apple":
            weight = rng.gauss(160, 22)
            colour = rng.gauss(0.36, 0.13)
            width = 70 + 0.12 * (weight - 160) + rng.gauss(0, 3.5)
        else:
            weight = rng.gauss(190, 24)
            colour = rng.gauss(0.72, 0.10)
            width = 76 + 0.12 * (weight - 190) + rng.gauss(0, 3.5)
        rows.append(
            {
                "weight_g": f"{clip(weight, 90, 280):.0f}",
                "width_mm": f"{clip(width, 50, 100):.1f}",
                "colour": f"{clip(colour, 0.02, 0.98):.2f}",
                "kind": kind,
            }
        )
    # Mix the two kinds together, then number the fruits and mix again, so
    # neither the kinds nor the ids are in order.
    rng.shuffle(rows)
    for number, row in enumerate(rows, start=1):
        row["id"] = f"F{number:03d}"
    rng.shuffle(rows)
    return rows


def plant_problems(rows, rng):
    apples = [i for i, row in enumerate(rows) if row["kind"] == "apple"]
    capital = rng.sample(apples, 2)
    others = [i for i in range(len(rows)) if i not in capital]
    picked = rng.sample(others, 11)
    for i in capital:
        rows[i]["kind"] = "Apple"
    for i in picked[0:5]:
        rows[i]["weight_g"] = ""
    rows[picked[5]]["weight_g"] = "n/a"
    for i in picked[6:9]:
        rows[i]["width_mm"] = ""
    rows[picked[9]]["kind"] = ""
    # The last pick is an untouched row. Put a second copy of it elsewhere.
    twin = dict(rows[picked[10]])
    rows.insert(rng.randrange(len(rows)), twin)


def main():
    rng = random.Random(SEED)
    rows = make_rows(rng)
    plant_problems(rows, rng)
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "fruit.csv"), "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=COLUMNS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    print(f"Wrote fruit.csv: {len(rows)} rows.")


if __name__ == "__main__":
    main()
