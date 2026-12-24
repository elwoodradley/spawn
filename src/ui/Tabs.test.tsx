// @vitest-environment jsdom
import { render } from "solid-js/web";
import { expect, it, vi } from "vitest";

import { activeFilePath, setActiveFilePath, setTabs } from "../app/state";
import Tabs from "./Tabs";

it.each([2, 5, 10, 20])(
  "keeps %i long Unicode tabs navigable across repeated resizes",
  async (count) => {
    const host = document.createElement("div");
    document.body.append(host);
    const files = Array.from({ length: count }, (_, i) => ({
      path: "/" + i + ".py",
      name: "学生 — très long exercice numéro " + i + ".py",
    }));
    setTabs(files);
    setActiveFilePath("/0.py");
    let resize = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const dispose = render(() => <Tabs />, host);
    try {
      for (const width of [2200, 460, 170, 620, 370, 155, 2200]) {
        Object.defineProperty(host, "clientWidth", { value: width, configurable: true });
        resize();
        expect(host.querySelectorAll(".sp-tab")).toHaveLength(count);
        expect(host.querySelectorAll(".sp-tabs-step")).toHaveLength(width < count * 100 ? 2 : 0);
        if (width < count * 100) {
          host.querySelector<HTMLButtonElement>('[aria-label="Previous tab"]')!.click();
          expect(activeFilePath()).toBe("/" + (count - 1) + ".py");
          expect(host.querySelector(".is-active")?.textContent).toContain(files.at(-1)?.name);
          host.querySelector<HTMLButtonElement>('[aria-label="Next tab"]')!.click();
          expect(activeFilePath()).toBe("/0.py");
        }
        await Promise.resolve();
      }
    } finally {
      dispose();
      host.remove();
      setTabs([]);
      setActiveFilePath(null);
      vi.unstubAllGlobals();
    }
  },
);

it("keeps the active tab reachable when tiling without changing files", async () => {
  let resize = () => {};
  const disconnect = vi.fn();
  const observe = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe = observe;
      disconnect = disconnect;
    },
  );
  const host = document.createElement("div");
  document.body.append(host);
  setTabs(["first.py", "last.py"].map((name) => ({ name, path: "/" + name })));
  setActiveFilePath("/last.py");
  const dispose = render(() => <Tabs />, host);
  try {
    await Promise.resolve();
    const strip = host.querySelector<HTMLElement>(".sp-tabs")!;
    const tab = strip.querySelector<HTMLElement>(".is-active")!;
    expect(observe).toHaveBeenCalledWith(strip);
    Object.defineProperty(strip, "clientWidth", { value: 300 });
    strip.getBoundingClientRect = () => new DOMRect(100, 0, 300, 32);
    tab.getBoundingClientRect = () => new DOMRect(360 - strip.scrollLeft, 0, 140, 32);
    resize();
    expect(strip.scrollLeft).toBe(100);
    resize();
    expect(strip.scrollLeft).toBe(100);
    strip.scrollLeft = 320;
    resize();
    expect(strip.scrollLeft).toBe(260);

    Object.defineProperty(host, "clientWidth", { value: 160, configurable: true });
    resize();
    expect(strip.style.getPropertyValue("--tab-width")).toBe("100%");
    host.querySelector<HTMLButtonElement>('[aria-label="Previous tab"]')!.click();
    expect(activeFilePath()).toBe("/first.py");
    host.querySelector<HTMLButtonElement>('[aria-label="Next tab"]')!.click();
    expect(activeFilePath()).toBe("/last.py");
    Object.defineProperty(host, "clientWidth", { value: 500 });
    resize();
    expect(host.querySelector(".sp-tabs-step")).toBeNull();
  } finally {
    dispose();
    host.remove();
    setTabs([]);
    setActiveFilePath(null);
    vi.unstubAllGlobals();
  }
  expect(disconnect).toHaveBeenCalledOnce();
});
