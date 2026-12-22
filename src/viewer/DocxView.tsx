/**
 * A read-only tab for a Word document: the handout next to the code. Renders
 * the converted HTML in the app's type and colours, with a find box, a
 * warnings note for anything the converter could not carry over, and a
 * refresh for when the file changes on disk.
 */
import { createEffect, createResource, createSignal, on, onCleanup, Show } from "solid-js";

import { pinHandout, pinnedHandout, setHandoutCollapsed, unpinHandout } from "../app/handout";
import { baseName, readBytes } from "../ipc";
import { docxToHtml, type DocxResult } from "./docx";
import "./DocxView.css";
import { clearMarks, focusMatch, markMatches } from "./find";

/**
 * Dispatched on `window` by the Find command. Its `detail.path` names the
 * document that should open its find box: with a handout pinned beside a
 * second document in a tab, two viewers are listening, and only the one the
 * reader is in may answer.
 */
export const DOCX_FIND_EVENT = "spawn:docx-find";

/** The document the keyboard is in, if it is in one. */
export function focusedDocument(): string | null {
  const within = document.activeElement?.closest("[data-docx-path]");
  return within instanceof HTMLElement ? (within.dataset.docxPath ?? null) : null;
}

export const ZOOM_MIN = 60;
export const ZOOM_MAX = 250;
export const ZOOM_STEP = 10;

/** The next zoom level, kept on the step grid and inside the limits. */
export function nextZoom(current: number, direction: 1 | -1): number {
  const stepped = Math.round(current / ZOOM_STEP) * ZOOM_STEP + direction * ZOOM_STEP;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, stepped));
}

async function load(path: string): Promise<DocxResult> {
  const bytes = await readBytes(path);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return docxToHtml(buffer as ArrayBuffer);
}

/** Scroll offset per document, so a handout reopens where it was left. */
const scrollMemory = new Map<string, number>();
/** Zoom and search text per document, for the same reason. The zoom is the
 *  document's own: it does not follow the editor's or the app's. */
const zoomMemory = new Map<string, number>();
const queryMemory = new Map<string, string>();

/**
 * What to say when a document cannot be shown. The converter's own message
 * ("Can't find end of central directory") means nothing to a student; the
 * usual causes do.
 */
export function unreadable(name: string, err: unknown): string {
  const detail = err instanceof Error ? err.message : String(err);
  return `SPAWN could not open ${name}. It may have been moved or deleted, be open in Word, or not be a Word document. (Details: ${detail})`;
}

export default function DocxView(props: { path: string; pinned?: boolean }) {
  const [version, setVersion] = createSignal(0);
  let scroller: HTMLDivElement | undefined;
  let scrollTimer: ReturnType<typeof setTimeout> | null = null;

  const rememberScroll = () => {
    if (scroller) scrollMemory.set(props.path, scroller.scrollTop);
  };
  const onScroll = () => {
    if (scrollTimer !== null) return;
    scrollTimer = setTimeout(() => {
      scrollTimer = null;
      rememberScroll();
    }, 150);
  };
  const [doc] = createResource(
    () => [props.path, version()] as const,
    ([path]) => load(path),
  );
  const [query, setQueryRaw] = createSignal(queryMemory.get(props.path) ?? "");
  const setQuery = (text: string) => {
    queryMemory.set(props.path, text);
    setQueryRaw(text);
  };
  const [zoom, setZoomRaw] = createSignal(zoomMemory.get(props.path) ?? 100);
  const setZoom = (percent: number) => {
    zoomMemory.set(props.path, percent);
    setZoomRaw(percent);
  };
  const [matches, setMatches] = createSignal<HTMLElement[]>([]);
  const [current, setCurrent] = createSignal(-1);
  let body: HTMLElement | undefined;
  let input: HTMLInputElement | undefined;

  const runFind = (q: string) => {
    if (!body) return;
    const found = markMatches(body, q);
    setMatches(found);
    setCurrent(found.length ? focusMatch(found, 0) : -1);
  };

  createEffect(
    on([doc, query], ([d, q]) => {
      if (d && body) queueMicrotask(() => runFind(q));
    }),
  );

  // Once the converted document is in the DOM, jump back to where the reader
  // was; the layout has to exist first, hence the frame delay.
  createEffect(
    on(doc, (d) => {
      if (!d) return;
      const remembered = scrollMemory.get(props.path);
      if (remembered === undefined) return;
      requestAnimationFrame(() => {
        if (scroller) scroller.scrollTop = remembered;
      });
    }),
  );

  const step = (delta: number) => setCurrent(focusMatch(matches(), current() + delta));

  const onKeyDown = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
      event.preventDefault();
      input?.focus();
      input?.select();
    }
  };

  const focusFind = (event: Event) => {
    // Addressed to one document; an event with no address is for whichever
    // viewer is the only one there.
    const wanted = (event as CustomEvent<{ path?: string } | null>).detail?.path;
    if (wanted !== undefined && wanted !== props.path) return;
    input?.focus();
    input?.select();
  };
  window.addEventListener(DOCX_FIND_EVENT, focusFind);
  onCleanup(() => {
    window.removeEventListener(DOCX_FIND_EVENT, focusFind);
    if (scrollTimer !== null) clearTimeout(scrollTimer);
    rememberScroll();
    if (body) clearMarks(body);
  });

  return (
    <section
      class="sp-docx"
      classList={{ "is-pinned": props.pinned === true }}
      aria-label={`${props.pinned ? "Pinned handout" : "Document"} ${baseName(props.path)}`}
      data-docx-path={props.path}
      onKeyDown={onKeyDown}
    >
      <header class="sp-docx__bar sp-no-print">
        <span class="sp-docx__name" title={props.path}>
          {baseName(props.path)}
        </span>
        <span class="sp-docx__hint">read-only</span>
        <span class="sp-docx__spacer" />
        <Show
          when={props.pinned}
          fallback={
            <button
              class="sp-docx__btn sp-docx__pin"
              title="Keep this handout beside your code while you work"
              onClick={() => pinHandout(props.path)}
            >
              Pin Handout
            </button>
          }
        >
          <button
            class="sp-docx__btn"
            title="Hide the handout for now; it stays pinned"
            aria-label="Hide the handout"
            onClick={() => setHandoutCollapsed(true)}
          >
            ‹
          </button>
          <button
            class="sp-docx__btn sp-docx__pin"
            title="Put the handout back in a tab"
            onClick={() => {
              if (pinnedHandout() === props.path) unpinHandout();
            }}
          >
            Unpin
          </button>
        </Show>
        <span class="sp-docx__break" />
        <input
          ref={(el) => (input = el)}
          class="sp-docx__find"
          type="search"
          placeholder={props.pinned ? "Find" : "Find in document"}
          aria-label={`Find in ${baseName(props.path)}`}
          value={query()}
          onInput={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") step(e.shiftKey ? -1 : 1);
            if (e.key === "Escape") setQuery("");
          }}
        />
        <Show when={query().trim().length >= 2}>
          <span class="sp-docx__count mono">
            {matches().length ? `${current() + 1}/${matches().length}` : "0"}
          </span>
          <button
            class="sp-docx__btn"
            aria-label="Previous match"
            title="Previous (Shift+Enter)"
            onClick={() => step(-1)}
          >
            ↑
          </button>
          <button
            class="sp-docx__btn"
            aria-label="Next match"
            title="Next (Enter)"
            onClick={() => step(1)}
          >
            ↓
          </button>
        </Show>
        <span class="sp-docx__spacer" />
        <span class="sp-docx__zoom" role="group" aria-label="Zoom the document">
          <button
            class="sp-docx__btn"
            title="Make the document smaller"
            aria-label="Zoom out"
            disabled={zoom() <= ZOOM_MIN}
            onClick={() => setZoom(nextZoom(zoom(), -1))}
          >
            −
          </button>
          <button
            class="sp-docx__btn sp-docx__zoom-value mono"
            aria-label="Reset handout zoom to 100%"
            title="Back to 100%"
            onClick={() => setZoom(100)}
          >
            {zoom()}%
          </button>
          <button
            class="sp-docx__btn"
            title="Make the document bigger"
            aria-label="Zoom in"
            disabled={zoom() >= ZOOM_MAX}
            onClick={() => setZoom(nextZoom(zoom(), 1))}
          >
            +
          </button>
        </span>
        <button
          class="sp-docx__btn"
          title="Read the file again from disk"
          aria-label="Reload the document"
          onClick={() => setVersion((v) => v + 1)}
        >
          ⟳
        </button>
      </header>
      <Show when={doc.error !== undefined}>
        <p class="sp-docx__croak">{unreadable(baseName(props.path), doc.error)}</p>
      </Show>
      <Show when={doc.loading && !doc.latest}>
        <p class="sp-docx__hint sp-docx__loading">Opening…</p>
      </Show>
      <div class="sp-docx__scroll" tabIndex={0} ref={(el) => (scroller = el)} onScroll={onScroll}>
        <Show when={doc.latest}>
          {(d) => (
            <>
              <Show when={d().multipleHighlights}>
                <p class="sp-docx__warnings">
                  Labels in brackets show the original Word highlight colours.
                </p>
              </Show>
              <Show when={d().warnings.length > 0}>
                <details class="sp-docx__warnings">
                  <summary>
                    {d().warnings.length} thing{d().warnings.length === 1 ? "" : "s"} the converter
                    could not carry over
                  </summary>
                  <ul>
                    {d().warnings.map((w) => (
                      <li>{w}</li>
                    ))}
                  </ul>
                </details>
              </Show>
              {/* Sanitized in docxToHtml; images are data URIs, links are http(s)/mailto only. */}
              <article
                class="sp-docx__body"
                style={{ zoom: `${zoom()}%` }}
                ref={(el) => (body = el)}
                innerHTML={d().html}
              />
            </>
          )}
        </Show>
      </div>
    </section>
  );
}
