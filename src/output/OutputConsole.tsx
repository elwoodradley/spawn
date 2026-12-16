/**
 * The console half of the output area: the find bar, the scrolling line
 * list (following the bottom unless the user scrolls up), and the stdin row.
 * Mod-F with the console focused opens find here instead of in the editor.
 */
import { createEffect, createMemo, on, onCleanup, onMount, Show } from "solid-js";

import { settings } from "../app/settings";
import {
  CONSOLE_REMEMBERS_ABOUT,
  EDITED_ABOUT,
  EDITED_NOTE,
  FRESH_PYTHON_ABOUT,
} from "../pool/labels";
import { output, spawnStatus } from "../spawn/controller";
import type { OutputLine } from "../spawn/output";
import Character from "../ui/Character";
import Icon from "../ui/Icon";
import OutputLines from "./OutputLines";
import StdinRow, { stdinRunning } from "./StdinRow";
import {
  closeFind,
  filterOnly,
  findOpen,
  findQuery,
  findStep,
  lineMatches,
  nextMatch,
  openFind,
  setFilterOnly,
  setFindQuery,
  showTimestamps,
  wrapLines,
} from "./view";

/** The tooltip of a row: what its label means, and that its code has changed. */
export function rowTitle(line: Pick<OutputLine, "label" | "edited">): string | null {
  const about =
    line.label === "fresh"
      ? FRESH_PYTHON_ABOUT
      : line.label === "console"
        ? CONSOLE_REMEMBERS_ABOUT
        : null;
  if (line.edited !== true) return about;
  return about ? `${EDITED_ABOUT}\n${about}` : EDITED_ABOUT;
}

/**
 * Put what the rows cannot say for themselves onto them: a label line's
 * tooltip, and the mark on every row of a block whose code has been edited
 * since it ran (drawn muted by the stylesheet; a table or chart shows the
 * note above itself). The rows are drawn by `OutputLines`, which knows
 * streams and tones only, so this is set on the finished rows.
 */
function markRows(scroller: HTMLElement, lines: readonly OutputLine[]): void {
  const marked = new Map<number, OutputLine>();
  for (const line of lines) if (line.label || line.edited) marked.set(line.id, line);
  for (const row of scroller.querySelectorAll<HTMLElement>("[data-line-id]")) {
    const line = marked.get(Number(row.dataset.lineId));
    const title = line ? rowTitle(line) : null;
    if (title) row.title = title;
    else row.removeAttribute("title");
    if (line?.edited) row.dataset.edited = EDITED_NOTE;
    else delete row.dataset.edited;
  }
}

export default function OutputConsole() {
  let scroller: HTMLDivElement | undefined;
  let findInput: HTMLInputElement | undefined;
  let following = true;
  let cursor = -1;
  /** The line the answer box sits on, while something is running. */
  const asking = () => (stdinRunning() ? output.promptLine() : null);

  let lastTop = 0;
  const onScroll = () => {
    if (!scroller) return;
    const top = scroller.scrollTop;
    const atBottom = top + scroller.clientHeight >= scroller.scrollHeight - 4;
    // Stop following only when the view moved up, which only the user does.
    // A block that grows (an image decoding, a frame sizing itself) can fire
    // a scroll event while the view is briefly above the bottom; that must
    // not count as scrolling away.
    if (atBottom) following = true;
    else if (top < lastTop - 2) following = false;
    lastTop = top;
  };

  // New lines: stick to the bottom if we were already there. Past the line
  // cap the length stays at the maximum (old lines go as new ones come), so
  // the dropped count is what changes then.
  createEffect(
    on(
      () => [output.lines.length, output.dropped()],
      () => {
        if (following && scroller) scroller.scrollTop = scroller.scrollHeight;
      },
    ),
  );

  // Figures, tables and HTML blocks grow after they are added (an image
  // decodes, a frame reports its height), which neither adds a line nor fires
  // a scroll event. Keep following while the content grows.
  onMount(() => {
    const content = scroller?.firstElementChild;
    if (!scroller || !content || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (following && scroller) scroller.scrollTop = scroller.scrollHeight;
    });
    observer.observe(content);
    onCleanup(() => observer.disconnect());
  });

  // A fresh run always starts at the bottom.
  createEffect(
    on(spawnStatus, (status) => {
      if (status === "running") following = true;
    }),
  );

  createEffect(
    on(findOpen, (open) => {
      if (open) queueMicrotask(() => findInput?.focus());
    }),
  );

  const hits = createMemo(() => {
    const q = findQuery();
    return q ? output.lines.filter((l) => lineMatches(l.text, q)) : [];
  });

  // Enter in the find bar: scroll the next hit into view.
  createEffect(
    on(findStep, (step) => {
      if (step === 0 || hits().length === 0 || !scroller) return;
      cursor = (cursor + 1) % hits().length;
      const id = hits()[cursor]?.id;
      const el = id === undefined ? null : scroller.querySelector(`[data-line-id="${id}"]`);
      el?.scrollIntoView({ block: "center" });
      following = false;
    }),
  );
  createEffect(on(findQuery, () => (cursor = -1)));

  // Rows are made anew when a label appears, a block's mark changes, or the
  // find filter hides and shows them; none of that happens per printed line.
  createEffect(
    on([output.marks, findQuery, filterOnly, findOpen], () => {
      if (scroller) markRows(scroller, output.lines);
    }),
  );

  onCleanup(() => output.flush());

  const onKeyDown = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "f" && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      openFind();
    } else if (e.key === "Escape" && findOpen()) {
      e.preventDefault();
      closeFind();
    }
  };

  return (
    <div class="sp-output__console" onKeyDown={onKeyDown}>
      <Show when={findOpen()}>
        <div class="sp-output__find" role="search">
          <Icon name="search" />
          <input
            ref={(el) => (findInput = el)}
            class="sp-output__find-input"
            type="text"
            placeholder="Find in output"
            spellcheck={false}
            value={findQuery()}
            onInput={(e) => setFindQuery(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                nextMatch();
              }
            }}
          />
          <span class="sp-output__find-count">
            {findQuery() ? `${hits().length} ${hits().length === 1 ? "line" : "lines"}` : ""}
          </span>
          <label class="sp-output__find-toggle">
            <input
              type="checkbox"
              checked={filterOnly()}
              onChange={(e) => setFilterOnly(e.currentTarget.checked)}
            />
            only matches
          </label>
          <button class="sp-output__find-close" title="Close (Esc)" onClick={closeFind}>
            <Icon name="close" size={12} />
          </button>
        </div>
      </Show>
      <div
        class="sp-output__scroller"
        classList={{ "is-nowrap": !wrapLines() }}
        tabIndex={0}
        ref={(el) => (scroller = el)}
        onScroll={onScroll}
      >
        <Show when={output.lines.length === 0 && !stdinRunning()}>
          <div class="sp-output__empty">
            <Show when={settings().ui.character}>
              <Character state="idle" size={40} decorative />
            </Show>
            <p>
              Press <kbd>Run</kbd> to see what your program does.
            </p>
          </div>
        </Show>
        <OutputLines
          lines={output.lines}
          query={findQuery()}
          filterOnly={filterOnly()}
          timestamps={showTimestamps()}
          promptLine={asking()}
        />
        {/* No question on the last line: input is still possible (a program
            reading stdin without a prompt), from a quiet row at the end. */}
        <Show when={asking() === null}>
          <StdinRow />
        </Show>
      </div>
    </div>
  );
}
