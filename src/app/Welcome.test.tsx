// @vitest-environment jsdom
import { render } from "solid-js/web";
import { beforeEach, describe, expect, it, vi } from "vitest";

const openExamples = vi.fn<(set: string) => Promise<void>>(() => Promise.resolve());
vi.mock("./examples", () => ({ openExamples }));
const croakToast = vi.fn<(text: string) => void>();
vi.mock("./toast", () => ({ croakToast }));

const { registerCommand } = await import("./commands");
const { default: Welcome } = await import("./Welcome");

function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(() => <Welcome />, host);
  const start = (title: string) =>
    [...host.querySelectorAll<HTMLButtonElement>(".sp-welcome__start")].find(
      (b) => b.querySelector(".sp-welcome__start-title")?.textContent === title,
    );
  return { host, dispose, start };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  document.body.replaceChildren();
  openExamples.mockClear();
  croakToast.mockClear();
});

describe("Try an example on the start page", () => {
  it("offers two starting points under one heading", () => {
    const { host, dispose } = mount();
    const section = host.querySelector(".sp-welcome__examples");
    expect(section?.querySelector("h2")?.textContent).toBe("Try an example");
    const titles = [...(section?.querySelectorAll(".sp-welcome__start-title") ?? [])];
    expect(titles.map((t) => t.textContent)).toEqual(["Python basics", "My first model"]);
    dispose();
  });

  it("opens the set that was picked", () => {
    const { start, dispose } = mount();
    start("Python basics")?.click();
    expect(openExamples).toHaveBeenLastCalledWith("basics");
    start("My first model")?.click();
    expect(openExamples).toHaveBeenLastCalledWith("firstModel");
    dispose();
  });

  it("opens a single file through the existing file picker command", () => {
    const run = vi.fn();
    const unregister = registerCommand({ id: "file.open", title: "Open a file", run });
    const { start, dispose } = mount();
    try {
      start("Open a file")?.click();
      expect(run).toHaveBeenCalledOnce();
    } finally {
      dispose();
      unregister();
    }
  });

  it("keeps New file and Open a project beside them", () => {
    const { start, dispose } = mount();
    expect(start("New file")).toBeDefined();
    expect(start("Open a project")).toBeDefined();
    dispose();
  });

  it("says so in plain words when the examples cannot be copied", async () => {
    openExamples.mockRejectedValueOnce(new Error("disk full"));
    const { start, dispose } = mount();
    start("My first model")?.click();
    await tick();
    expect(croakToast).toHaveBeenCalledWith("Could not open the examples: disk full");
    dispose();
  });
});
