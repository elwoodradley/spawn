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
  chartsShown,
  outputSource,
  elapsedMs,
  exitCode,
  metrics,
  outcome,
  output,
  spawnCommand,
  spawnStatus,
} from "../spawn/controller";
import { CURVE_MIN_POINTS, hasCurve, isMetricName } from "../spawn/metrics";
import { DEFAULT_MAX_LINES } from "../spawn/output";
import { showContextMenu } from "../ui/ContextMenu";
import Character, { characterForRun } from "../ui/Character";
import Icon from "../ui/Icon";
import { cmd, separator, type MenuEntry } from "../ui/menus";
import { formatElapsed } from "./chart";
import OutputConsole from "./OutputConsole";
import "./OutputPanel.css";
import RunPanel from "./RunPanel";
import { setShowTimestamps, setWrapLines, showTimestamps, wrapLines } from "./view";

type Tab = "output" | "run" | "check";

const [tab, setTab] = createSignal<Tab>("output");
let userPicked = false;

/**
 * Does this run look like training? Three values of `Score: 10` make a
 * curve too, and a counting loop must not pull the student away from their
 * own output. A curve with a metric's name (loss, acc…) or real progress does.
 */
function looksLikeTraining(): boolean {
  if (metrics.progress() !== null || metrics.epoch() !== null) return true;
  return metrics.series.some((s) => s.points.length >= 3 && isMetricName(s.name));
}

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
      () => hasCurve(metrics.series) && looksLikeTraining(),
      (curve) => {
        if (
          curve &&
          // A chart the program showed with plt.show() is in Output; do not
          // walk away from it to the Metrics tab.
          chartsShown() === 0 &&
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
  // Check is about the last check, never about a run: pressing Run there
  // would otherwise look like nothing happened.
  createEffect(
    on(spawnStatus, (status) => {
      if (status === "running" && (!userPicked || tab() === "check")) setTab("output");
    }),
  );
  // The program is asking a question, or has just failed: both are in the
  // Output tab, and neither may stay hidden behind Metrics.
  createEffect(
    on(
      () => spawnStatus() === "running" && output.promptLine() !== null,
      (asking) => {
        if (asking && tab() !== "output") setTab("output");
      },
    ),
  );
  createEffect(
    on(chartsShown, (count) => {
      if (count > 0 && tab() === "run" && !userPicked) setTab("output");
    }),
  );
  createEffect(
    on(outcome, (how) => {
      if (how === "croak" && tab() === "run" && !userPicked) setTab("output");
    }),
  );

  const override = () => (tab() === "output" ? outputSource() : null);
  const commandLabel = () => {
    const source = override();
    if (source) return source.file ? `${baseName(source.file)} · ${source.label}` : source.label;
    const ran = spawnCommand();
    if (!ran) return "";
    const file = baseName(ran.args[ran.args.length - 1] ?? "");
    return `${file} · in ${describeWorkingDirectory(ran.cwd)}`;
  };

  // The exact command, folder and exit code, for whoever needs them.
  const commandTitle = () => {
    const source = override();
    if (source) return source.file ?? source.label;
    const ran = spawnCommand();
    if (!ran) return "";
    const code = exitCode();
    const ended = code === null ? "" : `\nexit code ${code}`;
    return `${ran.program} ${ran.args.join(" ")}\nin ${ran.cwd}${ended}`;
  };

  const running = () => !override() && spawnStatus() === "running";
  const result = () => (override() ? "none" : outcome());
  const dotState = () => (running() ? "running" : result());

  const linesLabel = () => {
    const dropped = output.dropped();
    return dropped > 0 ? `Showing the last ${output.lines.length.toLocaleString()} lines` : "";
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
          <TabButton
            id="run"
            label="Metrics"
            current={tab()}
            badge={metrics.series.filter((s) => s.points.length >= CURVE_MIN_POINTS).length}
          />
          <TabButton id="check" label="Check" current={tab()} />
        </div>
        <Show
          when={settings().ui.character}
          fallback={<span class="sp-output__dot" classList={{ [`is-${dotState()}`]: true }} />}
        >
          <Character state={characterForRun(running(), result())} size={18} />
        </Show>
        <span class="sp-output__command mono" title={commandTitle()}>
          {commandLabel()}
        </span>
        <Show when={!override() && spawnCommand()}>
          <span class="sp-output__meta">{formatElapsed(elapsedMs())}</span>
        </Show>
        <Show when={linesLabel()}>
          <span
            class="sp-output__meta sp-output__dropped"
            title={`Only the last ${DEFAULT_MAX_LINES.toLocaleString()} lines are kept. ${output.dropped().toLocaleString()} older lines were removed.`}
          >
            {linesLabel()}
          </span>
        </Show>
        <span class="sp-output__spacer" />
        <Show when={tab() === "output"}>
          <button
            class="sp-output__button sp-output__clear"
            disabled={output.lines.length === 0}
            title="Clear the output"
            aria-label="Clear the output"
            onClick={() => void runCommand("output.clear")}
          >
            <Icon name="trash" size={14} />
            <span class="sp-output__clear-word">Clear</span>
          </button>
        </Show>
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
