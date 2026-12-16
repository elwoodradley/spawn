/**
 * The run panel: what a training script is doing right now. Elapsed time,
 * iteration rate, progress with an ETA, a strip of kept runs, and a live
 * chart per metric group (train and val of one metric share a chart).
 */
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  on,
  onCleanup,
  Show,
  untrack,
} from "solid-js";

import { runCommand } from "../app/commands";
import { settings } from "../app/settings";
import { baseName } from "../ipc";
import { elapsedMs, metrics, outcome, spawnCommand, spawnStatus } from "../spawn/controller";
import { analyzeHealth, type Finding } from "../spawn/health";
import { groupSeries, reuseGroups, type ChartGroup } from "../spawn/pairs";
import { promote } from "../spawn/promote";
import { HISTORY_LIMITS } from "../spawn/environmentDiff";
import {
  codeChanged,
  removeRun,
  runDetails,
  runLabel,
  runs,
  type RunRecord,
} from "../spawn/runHistory";
import { formatDuration, formatRate, formatValue } from "./chart";
import CompareView from "./CompareView";
import HealthStrip, { dismissedFindings, dismissFinding, toneOf } from "./HealthStrip";
import LossChart, { type ChartMarker, type OverlayRun } from "./LossChart";
import "./RunPanel.css";
import {
  compareMode,
  comparing,
  exitCompare,
  isPicked,
  toggleCompareMode,
  togglePick,
} from "./runPicker";

/** True when this run saved code that differs from the run before it. */
function changedFromPrevious(run: RunRecord): boolean {
  const list = runs();
  const prev = list[list.indexOf(run) - 1];
  return prev !== undefined && codeChanged(prev, run) === true;
}

/** How often the health check re-reads the curves while a run streams. */
const HEALTH_INTERVAL_MS = 300;

export default function RunPanel() {
  const progress = metrics.progress;
  const eta = () => {
    const p = progress();
    if (!p) return null;
    if (p.etaSeconds !== null) return p.etaSeconds;
    // Epoch-based progress has no ETA of its own; extrapolate from elapsed.
    if (p.fraction <= 0) return null;
    const elapsed = elapsedMs() / 1000;
    return elapsed / p.fraction - elapsed;
  };
  const percent = () => Math.round((progress()?.fraction ?? 0) * 100);

  const promoted = createMemo(() => promote(metrics.series));
  // Same group objects while only points change, so <For> keeps each chart.
  const groups = createMemo<ChartGroup[]>((prev) =>
    reuseGroups(prev ?? [], groupSeries(promoted().charted)),
  );

  // The Compare/Cancel button needs two runs; without them compare mode
  // would leave checkboxes behind with no way out.
  createEffect(() => {
    if (runs().length < 2 && compareMode()) exitCompare();
  });

  /** Runs the user switched off in a legend; everything else overlays. */
  const [hidden, setHidden] = createSignal<ReadonlySet<number>>(new Set());
  const toggle = (id: number) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // Only earlier runs of the same file: another script's loss (say one that
  // exploded to 10,000) would set the scale and flatten the live curve.
  const currentFile = () => {
    const ran = spawnCommand();
    return ran ? baseName(ran.args[ran.args.length - 1] ?? "") : null;
  };
  const overlays = createMemo<OverlayRun[]>(() => {
    if (!settings().run.overlayPrevious) return [];
    const file = currentFile();
    return (
      runs()
        // A run that printed no metrics is kept for its code; it has no curve.
        .filter((run) => run.series.length > 0 && (file === null || run.file === file))
        .map((run) => ({ run, enabled: !hidden().has(run.id) }))
    );
  });

  /**
   * Findings are recomputed on a timer while the run streams rather than on
   * every printed line: the analysis is O(n) but a flood prints thousands of
   * lines a second. The store is read untracked; `tick` drives the memo.
   */
  const [tick, setTick] = createSignal(0);
  createEffect(
    on(spawnStatus, (status) => {
      if (status !== "running") {
        setTick((t) => t + 1);
        return;
      }
      const timer = setInterval(() => setTick((t) => t + 1), HEALTH_INTERVAL_MS);
      onCleanup(() => clearInterval(timer));
    }),
  );
  const findings = createMemo<Finding[]>(() => {
    tick();
    if (!settings().run.health) return [];
    return untrack(() =>
      analyzeHealth({
        series: metrics.series,
        nonFinite: metrics.nonFinite(),
        xUnit: metrics.xUnit(),
      }),
    );
  });
  const visibleFindings = () => {
    const dismissed = dismissedFindings(spawnCommand());
    return findings().filter((f) => !dismissed.has(f.id));
  };
  const markersFor = (metric: string): ChartMarker[] =>
    visibleFindings()
      .filter((f) => f.metric.toLowerCase() === metric.toLowerCase())
      .map((f) => ({ step: f.step, label: f.label, tone: toneOf(f.kind) }));

  let chartsHost: HTMLDivElement | undefined;
  const [focused, setFocused] = createSignal<string | null>(null);
  let focusTimer: ReturnType<typeof setTimeout> | null = null;
  const focusChart = (finding: Finding) => {
    const slot = chartsHost?.querySelector<HTMLElement>(
      `[data-metric="${CSS.escape(finding.metric)}"]`,
    );
    slot?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setFocused(finding.metric);
    if (focusTimer !== null) clearTimeout(focusTimer);
    focusTimer = setTimeout(() => setFocused(null), 1500);
  };
  onCleanup(() => {
    if (focusTimer !== null) clearTimeout(focusTimer);
  });

  return (
    <section class="sp-run" aria-label="Run" classList={{ "is-comparing": comparing() !== null }}>
      <div class="sp-run__stats">
        <Stat label="elapsed" value={formatDuration(elapsedMs() / 1000)} />
        <Stat label="rate" value={formatRate(metrics.rate())} />
        <Show when={metrics.epoch()}>
          {(e) => (
            <Stat
              label="epoch"
              value={e().total !== null ? `${e().current}/${e().total}` : String(e().current)}
            />
          )}
        </Show>
        <Show when={metrics.step()}>
          {(s) => (
            <Stat
              label="step"
              value={s().total !== null ? `${s().current}/${s().total}` : String(s().current)}
            />
          )}
        </Show>
        <Show when={progress()}>
          {(p) => (
            <div class="sp-run__progress" title={`${p().current}/${p().total} from ${p().source}`}>
              <div
                class="sp-run__bar"
                role="progressbar"
                aria-valuenow={percent()}
                aria-valuemin="0"
                aria-valuemax="100"
              >
                <div class="sp-run__fill" style={{ width: `${percent()}%` }} />
              </div>
              <span class="sp-run__eta mono">
                {percent()}% ·{" "}
                {spawnStatus() === "running"
                  ? `about ${formatDuration(eta())} left`
                  : outcome() === "croak"
                    ? "ended with an error"
                    : outcome() === "stopped"
                      ? "stopped"
                      : "finished"}
              </span>
            </div>
          )}
        </Show>
      </div>
      <Show when={runs().length > 0 || spawnCommand()}>
        <div class="sp-run__runs" aria-label="Kept runs">
          <span class="sp-run__runs-label">runs</span>
          <For each={runs()}>
            {(run) => (
              <span
                class="sp-run__run"
                classList={{ "is-picked": isPicked(run.id) }}
                title={runDetails(run)}
              >
                <Show when={compareMode()}>
                  <input
                    type="checkbox"
                    class="sp-run__pick"
                    checked={isPicked(run.id)}
                    aria-label={`Pick run ${run.id} to compare`}
                    onChange={() => togglePick(run.id)}
                  />
                </Show>
                <span class="sp-run__run-dot" classList={{ [`is-${run.outcome}`]: true }} />
                <span>{run.file}</span>
                <span>{runLabel(run)}</span>
                <Show when={run.ranSavedVersion}>
                  <span
                    class="sp-run__saved"
                    title="The editor had unsaved changes when this run started. Python ran the last saved version of the file, and that is the code kept here."
                  >
                    Ran saved version
                  </span>
                </Show>
                <Show when={changedFromPrevious(run)}>
                  <span class="sp-run__changed" title="Code changed since the previous run">
                    ·
                  </span>
                </Show>
                <button
                  class="sp-run__run-x"
                  title="Forget this run"
                  aria-label={`Forget run ${run.id}`}
                  onClick={() => removeRun(run.id)}
                >
                  ×
                </button>
              </span>
            )}
          </For>
          <Show when={spawnCommand()}>
            {(cmd) => (
              <span class="sp-run__run is-now">
                <span
                  class="sp-run__run-dot"
                  classList={{ "is-ok": spawnStatus() === "running" }}
                />
                <span>{cmd().args[cmd().args.length - 1]?.split(/[\\/]/).pop()}</span>
                <span>now</span>
              </span>
            )}
          </Show>
          <Show when={runs().length >= 2}>
            <button
              class="sp-run__compare"
              classList={{ "is-active": compareMode() }}
              title="Pick two runs to see what changed in the code and the metrics"
              onClick={toggleCompareMode}
            >
              {compareMode() ? "Cancel" : "Compare"}
            </button>
          </Show>
          <Show when={compareMode() && comparing() === null}>
            <span class="sp-run__runs-hint">tick two runs</span>
          </Show>
          <Show when={runs().length > 0}>
            <button
              class="sp-run__clear"
              title={`Forget every kept run of this project. ${HISTORY_LIMITS}`}
              onClick={() => void runCommand("output.clearRunHistory")}
            >
              Clear history
            </button>
          </Show>
        </div>
      </Show>
      <Show when={comparing()}>
        {(pair) => <CompareView pair={pair()} onClose={exitCompare} />}
      </Show>
      <Show when={comparing() === null}>
        <HealthStrip
          findings={visibleFindings()}
          onFocus={focusChart}
          onDismiss={(id) => dismissFinding(spawnCommand(), id)}
        />
      </Show>
      <Show when={metrics.patternErrors().length > 0}>
        <p class="sp-run__error">
          A custom metric in Settings is not valid:{" "}
          {metrics
            .patternErrors()
            .map((e) => `${e.name} (${e.message})`)
            .join(", ")}
        </p>
      </Show>
      <Show
        when={groups().length > 0}
        fallback={
          <div class="sp-run__empty">
            <p>Nothing to chart yet.</p>
            <p class="sp-run__hint">
              Numbers your program prints again and again are drawn here as it runs, for example{" "}
              <code>loss: 0.234</code> or <code>epoch 3/10</code>. Three values make a line.{" "}
              <code>val_loss</code> lands on the same chart as <code>loss</code>.
            </p>
          </div>
        }
      >
        <Show when={promoted().scalars.length > 0}>
          <div
            class="sp-run__scalars"
            title="Values printed once or twice; three points make a chart"
          >
            <For each={promoted().scalars}>
              {(s) => (
                <span class="mono">
                  <span class="sp-run__scalar-name">{s.name}</span>
                  <span class="sp-run__scalar-value">
                    {formatValue(s.points[s.points.length - 1]?.value ?? 0, s.unit)}
                  </span>
                </span>
              )}
            </For>
          </div>
        </Show>
        <div class="sp-run__charts" ref={(el) => (chartsHost = el)}>
          <For each={groups()}>
            {(group) => (
              <div
                class="sp-run__slot"
                classList={{ "is-focused": focused() === group.metric }}
                data-metric={group.metric}
              >
                <LossChart
                  group={group}
                  xUnit={metrics.xUnit()}
                  overlays={overlays()}
                  onToggleOverlay={toggle}
                  markers={markersFor(group.metric)}
                />
              </div>
            )}
          </For>
        </div>
      </Show>
    </section>
  );
}

function Stat(props: { label: string; value: string }) {
  return (
    <div class="sp-run__stat">
      <span class="sp-run__stat-label">{props.label}</span>
      <span class="sp-run__stat-value mono">{props.value}</span>
    </div>
  );
}
