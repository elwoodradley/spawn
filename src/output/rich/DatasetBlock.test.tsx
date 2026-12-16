// @vitest-environment jsdom
import { render } from "solid-js/web";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DatasetHealth, DisplayPayload, TargetChoice } from "../../pool/protocol";

const datasetHealth =
  vi.fn<(name: string, target?: TargetChoice) => Promise<DatasetHealth | null>>();
vi.mock("../../pool/client", () => ({ pool: () => ({ datasetHealth }) }));

const { default: DatasetBlock } = await import("./DatasetBlock");

const report = (more: Partial<DatasetHealth> = {}): DatasetHealth => ({
  kind: "dataframe",
  rows: 400,
  cols: 2,
  sampled: 400,
  partial: false,
  findings: [
    {
      id: "missing",
      severity: "warn",
      title: "Missing values in 1 column",
      detail: "age: 12 missing of 400 (3%).",
      column: "age",
    },
  ],
  columns: [
    { name: "age", dtype: "float64", missing: 12, unique: 70 },
    { name: "survived", dtype: "int64", missing: 0, unique: 2 },
  ],
  target: { name: "survived", how: "name", why: "its name is a usual one" },
  ...more,
});

const payload: Extract<DisplayPayload, { kind: "dataset" }> = {
  kind: "dataset",
  name: "df",
  health: report(),
  checked: {
    at: new Date(2026, 0, 5, 9, 3, 7).getTime(),
    file: "/hw/train.py",
    line: 12,
    scope: "cell",
  },
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(() => <DatasetBlock payload={payload} />, host);
  const button = (text: string) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
  return { host, dispose, button };
}

describe("DatasetBlock", () => {
  beforeEach(() => datasetHealth.mockReset());

  it("says which run the report describes and names the target as a guess", () => {
    const t = mount();
    expect(t.host.textContent).toContain(
      "Checked at 09:03:07, after the cell at line 12 of train.py ran.",
    );
    expect(t.host.textContent).toContain(
      "Target (a guess): survived, because its name is a usual one.",
    );
    t.dispose();
  });

  it("checks again on request and shows the new report (same shape, values fixed)", async () => {
    datasetHealth.mockResolvedValue(report({ findings: [] }));
    const t = mount();
    expect(t.host.textContent).toContain("Missing values in 1 column");
    t.button("Check again")?.click();
    await tick();
    expect(datasetHealth).toHaveBeenCalledWith("df", null);
    expect(t.host.textContent).not.toContain("Missing values in 1 column");
    expect(t.host.textContent).toContain("No problems found in this DataFrame");
    expect(t.host.textContent).toMatch(/Checked again at \d\d:\d\d:\d\d, at your request/);
    t.dispose();
  });

  it("keeps the earlier report and says so when the variable is gone", async () => {
    datasetHealth.mockResolvedValue(null);
    const t = mount();
    t.button("Check again")?.click();
    await tick();
    expect(t.host.querySelector('[role="alert"]')?.textContent).toContain(
      "Could not check df again",
    );
    expect(t.host.textContent).toContain("Missing values in 1 column");
    expect(t.host.textContent).toContain("Checked at 09:03:07");
    t.dispose();
  });

  it("reruns the report with the target the student picks", async () => {
    datasetHealth.mockResolvedValue(
      report({ target: { name: "age", how: "chosen", why: "you chose it" } }),
    );
    const t = mount();
    const select = t.host.querySelector("select") as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual([
      "Guess for me",
      "No target",
      "age",
      "survived",
    ]);
    select.value = "c0";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await tick();
    expect(datasetHealth).toHaveBeenCalledWith("df", "age");
    expect(t.host.textContent).toContain("Target: age (your choice).");
    expect(select.value).toBe("c0");

    select.value = "none";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await tick();
    expect(datasetHealth).toHaveBeenLastCalledWith("df", false);
    t.dispose();
  });
});
