/**
 * The Variables tab of the sidebar: every variable in the Interactive Console with a one-line
 * summary. Click one to inspect it into the console as a rich block.
 */
import { createMemo, For, Show } from "solid-js";

import { runCommand } from "../app/commands";
import { output } from "../spawn/controller";
import Icon from "../ui/Icon";
import { consoleState, consoleStateText } from "./cellState";
import { pool, poolStatus } from "./client";
import ConsoleSummary from "./ConsoleSummary";
import { consoleSummaryShown } from "./inspectState";
import type { VariableInfo } from "./protocol";
import {
  filterVariables,
  lastRefreshAt,
  refreshVariables,
  setVariableFilter,
  sortVariables,
  typeClass,
  variableFilter,
  variables,
} from "./variables";
import "./VariablesPane.css";

export default function VariablesPane() {
  const shown = createMemo(() =>
    sortVariables(
      filterVariables(variables.list, variableFilter()),
      variables.changedAt,
      lastRefreshAt(),
    ),
  );

  const inspect = async (v: VariableInfo) => {
    output.system(`inspect ${v.name}`);
    const payload = await pool().inspect(v.name);
    if (payload) output.appendRich(payload, 0);
    else output.append("croak", `${v.name} could not be inspected\n`);
  };

  const cold = () => poolStatus() === "cold";

  return (
    <section class="sp-vars" aria-label="Variables">
      <header class="sp-vars__header">
        <span class="sp-vars__title">VARIABLES</span>
        <span class="sp-vars__status" classList={{ [`is-${poolStatus()}`]: true }}>
          {consoleStateText(consoleState(poolStatus(), variables.list.length))}
        </span>
        <span class="sp-vars__spacer" />
        <button
          class="sp-vars__btn"
          title="Refresh variables"
          disabled={cold()}
          onClick={() => void refreshVariables()}
        >
          <Icon name="refresh" />
        </button>
        <button
          class="sp-vars__btn"
          title="Restart the Interactive Console. Its variables are cleared; files on disk are not changed."
          disabled={cold()}
          onClick={() => void runCommand("pool.restart")}
        >
          <Icon name="trash" />
        </button>
      </header>
      <div class="sp-vars__search">
        <Icon name="search" size={12} />
        <input
          type="text"
          placeholder="Filter variables"
          spellcheck={false}
          value={variableFilter()}
          onInput={(e) => setVariableFilter(e.currentTarget.value)}
        />
      </div>
      <Show when={consoleSummaryShown()}>
        <ConsoleSummary />
      </Show>
      <Show when={variables.error}>
        <p class="sp-vars__error">{variables.error}</p>
      </Show>
      <Show
        when={shown().length > 0}
        fallback={
          <p class="sp-vars__empty">
            {cold()
              ? "The Interactive Console is not running. Run a cell or selection to start it."
              : variables.list.length === 0
                ? "No variables yet."
                : "No variable matches."}
          </p>
        }
      >
        <ul class="sp-vars__list" role="list">
          <For each={shown()}>
            {(v) => (
              <li>
                <button
                  class="sp-vars__row"
                  classList={{ "is-recent": (variables.changedAt[v.name] ?? 0) >= lastRefreshAt() }}
                  title={`${v.type} · click to inspect`}
                  onClick={() => void inspect(v)}
                >
                  <span class={`sp-vars__badge ${typeClass(v.type)}`}>{v.type}</span>
                  <span class="sp-vars__name mono">{v.name}</span>
                  <span class="sp-vars__summary mono">{v.summary}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </section>
  );
}
