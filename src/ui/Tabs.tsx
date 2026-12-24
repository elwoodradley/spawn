/**
 * The tab strip above the editor. Drag a tab to reorder it, right-click for
 * the close family, middle-click to close. Registers the tab commands while
 * mounted.
 */
import { createEffect, createSignal, For, on, onCleanup, onMount, Show } from "solid-js";

import { runCommand } from "../app/commands";
import { activeFilePath, closeTab, setActiveFilePath, setTabs, tabs } from "../app/state";
import { isDirty } from "../editor/documents";
import { showContextMenu } from "./ContextMenu";
import Icon from "./Icon";
import { registerTabCommands, tabMenu } from "./tabCommands";
import { reorder } from "./tabOrder";
import "./Tabs.css";

interface Drag {
  from: number;
  over: number;
  startX: number;
  moved: boolean;
}

export default function Tabs() {
  const [drag, setDrag] = createSignal<Drag | null>(null);
  let strip: HTMLDivElement | undefined;
  const [slots, setSlots] = createSignal(0);
  const measure = () => {
    const width = strip?.parentElement?.clientWidth ?? 0;
    // Reserve two 24px buttons and share the remaining width between whole tabs.
    setSlots(
      width && tabs().length > 1 && tabs().length * 100 > width
        ? Math.max(1, Math.floor((width - 48) / 100))
        : 0,
    );
  };

  // Tiling changes the strip width without changing the active file. Scroll
  // only this strip so the page and editor keep their positions.
  const revealActive = () => {
    const active = strip?.querySelector<HTMLElement>(".sp-tab.is-active");
    if (!strip || !active || !strip.clientWidth) return;
    const bounds = strip.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    if (tab.right > bounds.right) strip.scrollLeft += tab.right - bounds.right;
    else if (tab.left < bounds.left) strip.scrollLeft += tab.left - bounds.left;
  };

  onMount(() => {
    if (strip && typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        measure();
        revealActive();
      });
      observer.observe(strip);
      if (strip.parentElement) observer.observe(strip.parentElement);
      onCleanup(() => observer.disconnect());
    }
    const dispose = registerTabCommands();
    onCleanup(dispose);
  });

  /** Which tab index the pointer is over, from its x position. */
  const indexAt = (x: number): number => {
    if (!strip) return -1;
    const rows = [...strip.querySelectorAll<HTMLElement>(".sp-tab")];
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i]?.getBoundingClientRect();
      if (rect && x < rect.left + rect.width / 2) return i;
    }
    return rows.length - 1;
  };

  const onPointerDown = (e: PointerEvent, index: number) => {
    if (e.button !== 0) return;
    setDrag({ from: index, over: index, startX: e.clientX, moved: false });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    const d = drag();
    if (!d) return;
    const moved = d.moved || Math.abs(e.clientX - d.startX) > 4;
    setDrag({ ...d, over: indexAt(e.clientX), moved });
  };

  const onPointerUp = (e: PointerEvent, path: string) => {
    const d = drag();
    setDrag(null);
    if (!d) return;
    if (d.moved && d.over !== -1 && d.over !== d.from) {
      setTabs(reorder(tabs(), d.from, d.over));
    } else if (e.button === 0) {
      setActiveFilePath(path);
    }
  };

  // With more tabs than fit, the strip scrolls. Keep the open file's tab in
  // sight: a file whose tab cannot be seen looks like it is not open.
  createEffect(
    on([activeFilePath, tabs], () => {
      measure();
      queueMicrotask(revealActive);
    }),
  );

  return (
    <>
      <Show when={slots() > 0}>
        <button
          class="sp-tabs-step"
          aria-label="Previous tab"
          title="Previous tab"
          onClick={() => void runCommand("tab.prev")}
        >
          <Icon name="chevron-left" size={14} />
        </button>
      </Show>
      <div
        class="sp-tabs"
        classList={{ "has-overflow": slots() > 0 }}
        style={{ "--tab-width": slots() ? `${100 / slots()}%` : undefined }}
        role="tablist"
        ref={(el) => (strip = el)}
      >
        <For each={tabs()}>
          {(tab, i) => (
            <div
              class="sp-tab"
              classList={{
                "is-active": activeFilePath() === tab.path,
                "is-dirty": isDirty(tab.path),
                "is-dragging": drag()?.moved === true && drag()?.from === i(),
                "is-drop-before":
                  drag()?.moved === true && drag()?.over === i() && drag()?.from !== i(),
              }}
              role="tab"
              aria-selected={activeFilePath() === tab.path}
              title={tab.path}
              onPointerDown={(e) => onPointerDown(e, i())}
              onPointerMove={onPointerMove}
              onPointerUp={(e) => onPointerUp(e, tab.path)}
              onPointerCancel={() => setDrag(null)}
              onAuxClick={(e) => {
                if (e.button === 1) void closeTab(tab.path);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                showContextMenu(e.clientX, e.clientY, tabMenu(tab.path));
              }}
            >
              <span class="sp-tab-name">{tab.name}</span>
              <button
                class="sp-tab-close"
                aria-label={`Close ${tab.name}`}
                title={isDirty(tab.path) ? "Close (it has changes you have not saved)" : "Close"}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  void closeTab(tab.path);
                }}
              >
                <Icon name={isDirty(tab.path) ? "dot" : "close"} size={12} />
              </button>
            </div>
          )}
        </For>
      </div>
      <Show when={slots() > 0}>
        <button
          class="sp-tabs-step"
          aria-label="Next tab"
          title="Next tab"
          onClick={() => void runCommand("tab.next")}
        >
          <Icon name="chevron-right" size={14} />
        </button>
      </Show>
    </>
  );
}
