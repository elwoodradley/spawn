# 4. The learning rate
#
# This program learns to separate two groups of points. It needs no
# packages and no file: the points are made up below.
# Run it once (F5) and watch the loss curve in the Metrics tab.

import math
import random
import sys
import time

random.seed(7)

# 400 points in two groups. Each point has two numbers, x1 and x2.
# Y says which group a point belongs to: 0 or 1.
N = 400
X = [(random.gauss(-1.2, 0.9), random.gauss(-0.8, 0.9)) for _ in range(N // 2)]
X += [(random.gauss(1.2, 0.9), random.gauss(0.9, 0.9)) for _ in range(N // 2)]
Y = [0.0] * (N // 2) + [1.0] * (N // 2)

# The model is three numbers. They start at zero and are adjusted a little
# in every round. LR, the learning rate, is how big each adjustment is.
w = [0.0, 0.0]
b = 0.0
LR = 0.15
# Try this next. Change LR to 0.015, but before you run it, write your
# prediction on the line below. After 60 rounds, will the loss be higher,
# lower or about the same? Will the accuracy?
#
# My prediction:
#
# Then run it. In the Metrics tab, press Compare and tick the two runs.
EPOCHS = 60


def sigmoid(z: float) -> float:
    return 1.0 / (1.0 + math.exp(-z))


# The next two functions only draw the progress bar. You can skip them.
def clock(seconds: float) -> str:
    return f"{int(seconds) // 60:02d}:{int(seconds) % 60:02d}"


def bar(done: int, total: int, elapsed: float) -> str:
    frac = done / total
    filled = int(frac * 24)
    rate = done / elapsed if elapsed > 0 else 0.0
    eta = (total - done) / rate if rate > 0 else 0.0
    return (
        f"\r{int(frac * 100):3d}%|{'█' * filled}{' ' * (24 - filled)}| {done}/{total} "
        f"[{clock(elapsed)}<{clock(eta)}, {rate:.2f}it/s]"
    )


started = time.perf_counter()
for epoch in range(1, EPOCHS + 1):
    grad_w = [0.0, 0.0]
    grad_b = 0.0
    loss = 0.0
    correct = 0
    for (x1, x2), y in zip(X, Y):
        # p is the model's answer for this point, between 0 and 1.
        # Above 0.5 means "group 1".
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

    sys.stderr.write(bar(epoch, EPOCHS, time.perf_counter() - started))
    sys.stderr.flush()
    print(f"epoch {epoch}/{EPOCHS} loss: {loss / N:.4f} acc: {correct / N:.3f}")
    time.sleep(0.08)

sys.stderr.write("\n")
print(f"done. weights {w[0]:.3f}, {w[1]:.3f}; bias {b:.3f}")

# After you have compared the two runs:
# Did both models get the same number of points right?
# Were they equally sure about their answers?
# Accuracy counts how many answers were on the right side of 0.5.
# Loss also looks at how far each answer was from the truth.
# Two models can agree on every answer and still differ in loss.
#
# Exercise 5 asks whether that still holds on points the model has not seen.
