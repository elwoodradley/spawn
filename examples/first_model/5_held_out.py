# 5. Points the model has not seen
#
# The same model and the same 400 points as exercise 4, with one change:
# 100 of the points are kept back. The model learns from the other 300 and
# never adjusts itself on the 100. Each round it is measured on both.
#
# In exercise 4 the two learning rates gave the same accuracy. Do you expect
# the same on points the model has not seen? Write your guess, then run this
# with LR = 0.15 and again with LR = 0.015.
#
# My guess:

import math
import random
import sys
import time

random.seed(7)

N = 400
X = [(random.gauss(-1.2, 0.9), random.gauss(-0.8, 0.9)) for _ in range(N // 2)]
X += [(random.gauss(1.2, 0.9), random.gauss(0.9, 0.9)) for _ in range(N // 2)]
Y = [0.0] * (N // 2) + [1.0] * (N // 2)

# Put the points in a mixed-up order, then keep the first 100 back.
# Without the mixing, the held-out part would all be from one group.
order = list(range(N))
random.shuffle(order)
held_out = order[:100]
training = order[100:]

w = [0.0, 0.0]
b = 0.0
LR = 0.15
EPOCHS = 60


def sigmoid(z):
    return 1.0 / (1.0 + math.exp(-z))


def measure(points):
    """Loss and accuracy on some of the points, without changing the model."""
    loss = 0.0
    correct = 0
    for i in points:
        x1, x2 = X[i]
        y = Y[i]
        p = sigmoid(w[0] * x1 + w[1] * x2 + b)
        loss += -(y * math.log(p + 1e-9) + (1 - y) * math.log(1 - p + 1e-9))
        correct += int((p > 0.5) == (y > 0.5))
    return loss / len(points), correct / len(points)


for epoch in range(1, EPOCHS + 1):
    # Measure first, on both parts, with the model as it is now.
    loss, acc = measure(training)
    val_loss, val_acc = measure(held_out)

    # Then adjust the model, using the training part only.
    grad_w = [0.0, 0.0]
    grad_b = 0.0
    for i in training:
        x1, x2 = X[i]
        d = sigmoid(w[0] * x1 + w[1] * x2 + b) - Y[i]
        grad_w[0] += d * x1
        grad_w[1] += d * x2
        grad_b += d
    w[0] -= LR * grad_w[0] / len(training)
    w[1] -= LR * grad_w[1] / len(training)
    b -= LR * grad_b / len(training)

    # "val" is short for validation, the usual name for results on
    # held-out data. loss and acc are the training part.
    print(
        f"epoch {epoch}/{EPOCHS} loss: {loss:.4f} val_loss: {val_loss:.4f} "
        f"acc: {acc:.3f} val_acc: {val_acc:.3f}"
    )
    sys.stdout.flush()
    time.sleep(0.08)

print(f"done. weights {w[0]:.3f}, {w[1]:.3f}; bias {b:.3f}")

# After both runs, open the Metrics tab. loss and val_loss are drawn on one
# chart, and so are acc and val_acc. Press Compare and tick the two runs.
#
# Was your guess right?
# Is val_acc higher or lower than acc? Is that what you expected?
# Which would you report to someone who wants to use the model on new
# points: acc or val_acc? Why?
#
# Try this: change order[:100] and order[100:] to keep only 20 points back.
# Run it a few times with a different number in random.seed(). Does val_acc
# move around more than it did with 100 points? Why might that be?
