"""Train a tiny MLP with PyTorch. Needs torch.

Watch the status bar: SPAWN shows the torch version and which device it will
use. The Metrics tab plots the loss as it prints. If torch is not installed,
the import fails with ModuleNotFoundError, and SPAWN's error card offers to
install it.
"""

import time

import torch

device = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
print(f"torch {torch.__version__} on {device}")

torch.manual_seed(0)
x = torch.randn(2048, 16, device=device)
true_w = torch.randn(16, 1, device=device)
y = (x @ true_w + 0.1 * torch.randn(2048, 1, device=device)).sign()

model = torch.nn.Sequential(
    torch.nn.Linear(16, 64), torch.nn.ReLU(), torch.nn.Linear(64, 1)
).to(device)
opt = torch.optim.Adam(model.parameters(), lr=1e-2)
loss_fn = torch.nn.BCEWithLogitsLoss()

for step in range(1, 201):
    logits = model(x)
    loss = loss_fn(logits, (y > 0).float())
    opt.zero_grad()
    loss.backward()
    opt.step()
    if step % 5 == 0:
        acc = ((logits > 0) == (y > 0)).float().mean().item()
        print(f"step {step} loss: {loss.item():.4f} acc: {acc:.3f}")
        time.sleep(0.03)

print("done")
