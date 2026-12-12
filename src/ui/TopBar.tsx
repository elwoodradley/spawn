/**
 * The bar across the top of the window: one button that holds every menu,
 * the open files as tabs, and Run and Check. It replaces a classic
 * File / Edit / View menu bar: a beginner needs Run in reach, not seven
 * menus, and everything else is one click (or Mod-Shift-P) away.
 */
import { createSignal, onCleanup, onMount, Show } from "solid-js";

import { runCommand } from "../app/commands";
import { chordLabel } from "../app/keybindings";
import { setSidebarTab, sidebarVisible } from "../app/layout";
import { activeFilePath, brood } from "../app/state";
import { spawnStatus, stopSpawn } from "../spawn/controller";
import Icon from "./Icon";
import { MenuList } from "./MenuBar";
import { activateEntry, cmd, separator, type Menu, type MenuEntry } from "./menus";
import Tabs from "./Tabs";
import "./TopBar.css";

/** Every menu as one list: the palette first, then each menu as a submenu. */
export function allCommandsMenu(menus: Menu[]): MenuEntry[] {
  return [
    cmd("palette.open", { label: "Search all commands…" }),
    separator,
    ...menus.map((menu): MenuEntry => ({ kind: "submenu", label: menu.label, items: menu.items })),
  ];
}

export default function TopBar(props: { menus: () => Menu[] }) {
  const [open, setOpen] = createSignal(false);
  let root: HTMLDivElement | undefined;

  onMount(() => {
    const onPointer = (e: MouseEvent) => {
      if (open() && root && !root.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (open() && e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    const close = () => setOpen(false);
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", close);
    onCleanup(() => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", close);
    });
  });

  const runnable = () => /\.pyw?$/i.test(activeFilePath() ?? "");
  // A greyed-out button with no reason given reads as broken.
  const whyNot = () =>
    activeFilePath() === null
      ? "Open a Python file first"
      : "Only Python files can be run (names ending in .py)";

  return (
    <header class="sp-topbar sp-chrome sp-no-print">
      <div class="sp-topbar__menu" ref={(el) => (root = el)}>
        <button
          class="sp-topbar__menu-button"
          classList={{ "is-open": open() }}
          title={`Menu. Search all commands with ${chordLabel("Mod-Shift-P")}`}
          aria-label="Menu"
          aria-haspopup="menu"
          aria-expanded={open()}
          onClick={() => setOpen(!open())}
        >
          <Icon name="menu" size={16} />
          <span class="sp-topbar__brand">SPAWN</span>
        </button>
        <Show when={open()}>
          <div class="sp-menubar__dropdown">
            <MenuList
              items={allCommandsMenu(props.menus())}
              focusIndex={null}
              onPick={(entry) => {
                setOpen(false);
                void activateEntry(entry);
              }}
            />
          </div>
        </Show>
      </div>
      <Show when={brood()}>
        <button
          class="sp-topbar__files"
          classList={{ "is-on": sidebarVisible() }}
          title={`${sidebarVisible() ? "Hide" : "Show"} the files in this project (${chordLabel("Mod-B")})`}
          aria-pressed={sidebarVisible()}
          onClick={() => {
            // The button says Files, so it shows files, whichever tab the
            // side panel was left on.
            if (!sidebarVisible()) setSidebarTab("brood");
            void runCommand("view.toggleSidebar");
          }}
        >
          <Icon name="folder" size={14} />
          Files
        </button>
      </Show>
      <div class="sp-topbar__tabs">
        <Tabs />
      </div>
      <div class="sp-topbar__actions">
        <Show
          when={spawnStatus() === "running"}
          fallback={
            <button
              class="sp-topbar__run"
              disabled={!runnable()}
              title={runnable() ? `Run this file (${chordLabel("F5")})` : whyNot()}
              onClick={() => void runCommand("spawn.run")}
            >
              <Icon name="play" size={12} />
              Run
            </button>
          }
        >
          <button
            class="sp-topbar__run is-stop"
            title={`Stop the program (${chordLabel("Shift-F5")})`}
            onClick={() => void stopSpawn()}
          >
            <Icon name="stop" size={12} />
            Stop
          </button>
        </Show>
        <button
          class="sp-topbar__button"
          disabled={!runnable()}
          title={runnable() ? `Check this file before submitting (${chordLabel("F6")})` : whyNot()}
          onClick={() => void runCommand("check.run")}
        >
          Check
        </button>
      </div>
    </header>
  );
}
