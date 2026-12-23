// @vitest-environment jsdom
import { render } from "solid-js/web";
import { expect, it, vi } from "vitest";

import { setActiveFilePath, setTabs } from "../app/state";
import Tabs from "./Tabs";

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
  } finally {
    dispose();
    setTabs([]);
    setActiveFilePath(null);
    vi.unstubAllGlobals();
  }
  expect(disconnect).toHaveBeenCalledOnce();
});
