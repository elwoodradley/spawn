/**
 * The output area: one header (status, command, Clear, more) and the tabs
 * under it. Run, Stop and Check are in the top bar. "Output" is the console with stdin; "Metrics" is the
 * live training-metrics view. The Metrics tab opens itself the first time a run prints
 * a metric, when the setting allows and the user has not picked a tab by
 * hand this session.
 */
import { createEffect, createSignal, Match, on, Show, Switch } from "solid-js";

import { runCommand } from "../app/commands";
import { chordLabel } from "../app/keybindings";
import { canPlaceBeside, outputSide } from "../app/layout";
import CheckPanel from "../check/CheckPanel";
import { settings } from "../app/settings";
import { describeWorkingDirectory } from "../app/project";
import { baseName } from "../ipc";
import NudgeBar from "../nudges/NudgeBar";
import {
  elapsedMs,
  exitCode,
  metrics,
  outcome,
  output,
  spawnCommand,
  spawnStatus,
} from "../spawn/controller";
import { hasCurve } from "../spawn/metrics";
import { showContextMenu } from "../ui/ContextMenu";
import Character, { characterForRun } from "../ui/Character";
import Icon from "../ui/Icon";
import { cmd, separator, type MenuEntry } from "../ui/menus";
import OutputConsole from "./OutputConsole";
import "./OutputPanel.css";
import RunPanel from "./RunPanel";
import { setShowTimestamps, setWrapLines, showTimestamps, wrapLines } from "./view";

type Tab = "output" | "run" | "check";

const [tab, setTab] = createSignal<Tab>("output");
let userPicked = false;

export function showOutputTab(next: Tab): void {
  userPicked = true;
  setTab(next);
}

/** The right-click / "more" menu for the console. */
export function outputMenu(): MenuEntry[] {
  return [
    cmd("output.find"),
    cmd("output.copy"),
    cmd("output.save"),
    separator,
    {
      kind: "action",
      label: "Wrap long lines",
      checked: wrapLines(),
      run: () => {
        setWrapLines(!wrapLines());
      },
    },
    {
      kind: "action",
      label: "Show timestamps",
      checked: showTimestamps(),
      run: () => {
        setShowTimestamps(!showTimestamps());
      },
    },
    separator,
    cmd("output.clear"),
  ];
}

export default function OutputPanel() {
  createEffect(
    on(
      // A curve, not a count: a beginner's `print(f"Total: {total}")` is read
      // as a metric too, and one value must not hide the program's output.
      () => hasCurve(metrics.series),
      (curve) => {
        if (
          curve &&
          !userPicked &&
          settings().spawn.autoShowRunTab &&
          spawnStatus() === "running"
        ) {
          setTab("run");
        }
      },
    ),
  );
  // A tab SPAWN switched to by itself does not carry over: each run starts
  // on its output. A tab the student picked stays.
  createEffect(
    on(spawnStatus, (status) => {
      if (status === "running" && !userPicked) setTab("output");
    }),
  );

  const commandLabel = () => {
    const ran = spawnCommand();
    if (!ran) return "";
    return `${baseName(ran.program)} ${ran.args.map(baseName).join(" ")} · in ${describeWorkingDirectory(ran.cwd)}`;
  };

  const commandTitle = () => {
    const ran = spawnCommand();
    return ran ? `${ran.program} ${ran.args.join(" ")}\nin ${ran.cwd}` : "";
  };

  const dotState = () => (spawnStatus() === "running" ? "running" : outcome());

  const linesLabel = () => {
    const dropped = output.dropped();
    return dropped > 0 ? `${output.lines.length} lines · ${dropped} dropped` : "";
  };

  const openMore = (e: MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    showContextMenu(rect.left, rect.bottom + 2, outputMenu());
  };

  return (
    <section
      class="sp-output sp-no-print"
      aria-label="Output"
      onContextMenu={(e) => {
        if (tab() !== "output") return;
        e.preventDefault();
        showContextMenu(e.clientX, e.clientY, outputMenu());
      }}
    >
      <header class="sp-output__header">
        <div class="sp-output__tabs" role="tablist">
          <TabButton id="output" label="Output" current={tab()} />
          <TabButton id="run" label="Metrics" current={tab()} badge={metrics.series.length} />
          <TabButton id="check" label="Check" current={tab()} />
        </div>
        <Show
          when={settings().ui.character}
          fallback={<span class="sp-output__dot" classList={{ [`is-${dotState()}`]: true }} />}
        >
          <Character state={characterForRun(spawnStatus() === "running", outcome())} size={18} />
        </Show>
        <span class="sp-output__command mono" title={commandTitle()}>
          {commandLabel()}
        </span>
        <Show when={spawnCommand()}>
          <span class="sp-output__meta">{formatElapsed(elapsedMs())}</span>
          <Show when={exitCode() !== null}>
            <span class="sp-output__meta">exit {exitCode()}</span>
          </Show>
        </Show>
        <Show when={linesLabel()}>
          <span
            class="sp-output__meta sp-output__dropped"
            title="The console keeps the last 10,000 lines"
          >
            {linesLabel()}
          </span>
        </Show>
        <span class="sp-output__spacer" />
        <button
          class="sp-output__button sp-output__icon-button"
          title="More"
          aria-label="More output actions"
          onClick={openMore}
        >
          ⋯
        </button>
        <button
          class="sp-output__button sp-output__icon-button"
          disabled={!canPlaceBeside()}
          title={
            !canPlaceBeside()
              ? "Make the window wider to put the results beside the code"
              : outputSide() === "right"
                ? "Move the results below the code"
                : "Move the results beside the code"
          }
          aria-label="Move the results"
          onClick={() => void runCommand("view.moveOutput")}
        >
          <Icon name={outputSide() === "right" ? "panel" : "panel-right"} size={14} />
        </button>
        <button
          class="sp-output__button sp-output__icon-button"
          title={`Hide the results (${chordLabel("Mod-J")})`}
          aria-label="Hide the results"
          onClick={() => void runCommand("view.toggleOutput")}
        >
          <Icon name={outputSide() === "right" ? "chevron-right" : "chevron-down"} size={14} />
        </button>
      </header>
      <NudgeBar />
      <Switch fallback={<RunPanel />}>
        <Match when={tab() === "output"}>
          <OutputConsole />
        </Match>
        <Match when={tab() === "check"}>
          <CheckPanel />
        </Match>
      </Switch>
    </section>
  );
}

function TabButton(props: { id: Tab; label: string; current: Tab; badge?: number }) {
  return (
    <button
      role="tab"
      class="sp-output__tab"
      classList={{ "is-active": props.current === props.id }}
      aria-selected={props.current === props.id}
      onClick={() => showOutputTab(props.id)}
    >
      {props.label}
      <Show when={(props.badge ?? 0) > 0}>
        <span class="sp-output__tab-badge">{props.badge}</span>
      </Show>
    </button>
  );
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return minutes > 0
    ? `${minutes}:${String(seconds).padStart(2, "0")}.${tenths}`
    : `${seconds}.${tenths}s`;
}
