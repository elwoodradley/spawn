# 3. Train a model and look at its mistakes
#
# This trains a small model to tell apples from oranges using two columns
# of fruit.csv: weight_g and colour. Then it lists the fruits it got wrong.
# It needs pandas, like exercise 2.
#
# Before you run this: out of every 100 fruits, how many do you think a
# model can get right from weight and colour alone? Open fruit.csv and look
# at a few rows of each kind before you answer.
#
# My guess:

import math

import pandas as pd

# Clean the table. These are the fixes from exercise 2, plus two more.
df = pd.read_csv("fruit.csv")
df["weight_g"] = pd.to_numeric(df["weight_g"], errors="coerce")
df["kind"] = df["kind"].str.lower()  # Apple and apple are the same kind
df = df.drop_duplicates()  # one fruit is in the file twice
df = df.dropna(subset=["weight_g", "kind"])  # a row is no use without both
print(f"{len(df)} fruits left after cleaning")

# From here on it is plain Python lists, one item per fruit.
ids = df["id"].tolist()
weights = df["weight_g"].tolist()
colours = df["colour"].tolist()
kinds = df["kind"].tolist()
N = len(ids)


# Weight is around 170 and colour is below 1. Models learn badly from
# numbers of such different sizes, so put both on the same scale:
# 0 for an average fruit, about +1 or -1 for an unusual one.
def rescale(values):
    mean = sum(values) / len(values)
    spread = math.sqrt(sum((v - mean) ** 2 for v in values) / len(values))
    return [(v - mean) / spread for v in values]


X = list(zip(rescale(weights), rescale(colours)))
Y = [1.0 if kind == "orange" else 0.0 for kind in kinds]  # 1 means orange


def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-z))


# The model is three numbers: one for weight, one for colour and one extra.
# They start at zero. Each round looks at every fruit and adjusts them a
# little so the answers move towards the truth.
w = [0.0, 0.0]
b = 0.0
LR = 0.5
EPOCHS = 100

for epoch in range(1, EPOCHS + 1):
    grad_w = [0.0, 0.0]
    grad_b = 0.0
    loss = 0.0
    correct = 0
    for (x1, x2), y in zip(X, Y):
        # p is the model's answer for this fruit, between 0 and 1.
        # Above 0.5 means "orange".
        p = sigmoid(w[0] * x1 + w[1] * x2 + b)
        loss += -(y * math.log(p + 1e-9) + (1 - y) * math.log(1 - p + 1e-9))
        correct += int((p > 0.5) == (y > 0.5))
        d = p - y
        grad_w[0] += d * x1
        grad_w[1] += d * x2
        grad_b += d
    w[0] -= LR * grad_w[0] / N
    w[1] -= LR * grad_w[1] / N
    b -= LR * grad_b / N
    if epoch % 10 == 0:
        print(f"epoch {epoch}/{EPOCHS} loss: {loss / N:.4f} acc: {correct / N:.3f}")

print()
print(f"The trained model: weight {w[0]:.2f}, colour {w[1]:.2f}, extra {b:.2f}")

# Ask the trained model about every fruit and keep the ones it gets wrong.
wrong = []
for i in range(N):
    p = sigmoid(w[0] * X[i][0] + w[1] * X[i][1] + b)
    guess = "orange" if p > 0.5 else "apple"
    if guess != kinds[i]:
        wrong.append(i)

print(f"Right: {N - len(wrong)} of {N} fruits. Accuracy: {(N - len(wrong)) / N:.3f}")
print()
print(f"The {len(wrong)} it got wrong:")
for i in wrong:
    guess = "apple" if kinds[i] == "orange" else "orange"
    numbers = f"weight {weights[i]:.0f} g  colour {colours[i]:.2f}"
    print(f"  {ids[i]}  {numbers}  is {kinds[i]}, model said {guess}")

# Pick one wrong row. Find its id in fruit.csv and look at its numbers.
# Would you have got it right?
#
# My answer:
#
# Things to notice:
# Accuracy is a count: the fruits it got right, divided by all the fruits.
# Every wrong answer is one real row that you can look up by its id.
# The trained model is only the three numbers printed above. Nothing else
# was learned.
# The model was measured on the same fruits it learned from. Exercise 5 is
# about why that can flatter a model.
#
# Try this: the cleaning dropped the fruits with no weight. Fill them in
# instead. Add the first line below above the drop_duplicates line, change
# the dropna line to the second, and run it again:
#
#   df["weight_g"] = df["weight_g"].fillna(df["weight_g"].median())
#   df = df.dropna(subset=["kind"])
#
# How many fruits are there now? Did the list of wrong rows change? Are any
# of the filled-in fruits on it?
