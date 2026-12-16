/**
 * Dispatch an Interactive Console payload to its renderer. Text is a plain
 * mono line. Where a value can be read more than one way (see views.ts) this
 * holds the view the student switched to and hands each card its "View as …"
 * row.
 */
import { createSignal, For, Match, Show, Switch } from "solid-js";

import { pool } from "../../pool/client";
import type { DisplayPayload } from "../../pool/protocol";
import ArrayBlock from "./ArrayBlock";
import DatasetBlock from "./DatasetBlock";
import ErrorBlock from "./ErrorBlock";
import FigureBlock from "./FigureBlock";
import HtmlBlock from "./HtmlBlock";
import ImagesBlock from "./ImagesBlock";
import MatrixBlock from "./MatrixBlock";
import "./rich.css";
import TableBlock from "./TableBlock";
import { viewInfo, type ViewChoice } from "./views";

export default function RichBlock(props: { payload: DisplayPayload }) {
  const [chosen, setChosen] = createSignal<DisplayPayload | null>(null);
  const [problem, setProblem] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  const shown = () => chosen() ?? props.payload;
  const info = () => viewInfo(props.payload, shown());

  const choose = async (choice: ViewChoice): Promise<void> => {
    setProblem(null);
    const target = choice.target;
    if (target === "original") setChosen(null);
    else if ("request" in target) {
      setBusy(true);
      try {
        const reply = await pool().viewAs(target.ref, target.request);
        if (reply.status === "ok") setChosen(reply.payload);
        else setProblem(`Could not draw this as images. ${reply.message}`);
      } catch {
        setProblem("Could not draw this as images.");
      } finally {
        setBusy(false);
      }
    } else setChosen(target);
  };

  const views = () => (
    <Show when={info().note || info().choices.length > 0 || problem()}>
      <div class="sp-rich__views">
        <Show when={info().note}>
          <span class="sp-rich__views-note">{info().note}</span>
        </Show>
        <For each={info().choices}>
          {(choice) => (
            <button
              type="button"
              class="sp-rich__button"
              title={choice.title}
              disabled={busy()}
              onClick={() => void choose(choice)}
            >
              {choice.label}
            </button>
          )}
        </For>
        <Show when={problem()}>
          <span class="sp-rich__warn" role="status">
            {problem()}
          </span>
        </Show>
      </div>
    </Show>
  );

  /** The payload on show when it is of this kind, for a Match. */
  const as = <K extends DisplayPayload["kind"]>(kind: K) => {
    const p = shown();
    return p.kind === kind && (p as Extract<DisplayPayload, { kind: K }>);
  };

  return (
    <Switch>
      <Match when={as("text")}>
        {(p) => <pre class="sp-rich sp-rich--text mono">{p().text}</pre>}
      </Match>
      <Match when={as("figure")}>{(p) => <FigureBlock payload={p()} />}</Match>
      <Match when={as("table")}>{(p) => <TableBlock payload={p()} views={views()} />}</Match>
      <Match when={as("array")}>{(p) => <ArrayBlock payload={p()} views={views()} />}</Match>
      <Match when={as("matrix")}>{(p) => <MatrixBlock payload={p()} views={views()} />}</Match>
      <Match when={as("images")}>{(p) => <ImagesBlock payload={p()} views={views()} />}</Match>
      <Match when={as("html")}>{(p) => <HtmlBlock payload={p()} />}</Match>
      <Match when={as("dataset")}>{(p) => <DatasetBlock payload={p()} />}</Match>
      <Match when={as("error")}>{(p) => <ErrorBlock payload={p()} />}</Match>
    </Switch>
  );
}
