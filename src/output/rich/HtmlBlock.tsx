/**
 * HTML from a library's `_repr_html_`, shown in a sandboxed iframe. The frame
 * gets scripts but no same-origin access, so nothing in it can reach the app,
 * its storage or the file system. A small script inside reports the content
 * height by postMessage and the frame is sized to it.
 *
 * A `srcdoc` frame inherits the window's content security policy, which
 * allows a script only when it carries the page's nonce. Scripts here are
 * meant to run (inside the sandbox), so each one is given the nonce. The
 * policy still applies inside the frame in every other way: it cannot fetch
 * from the network or load remote images.
 */
import { onCleanup, onMount } from "solid-js";

import type { DisplayPayload } from "../../pool/protocol";

type Html = Extract<DisplayPayload, { kind: "html" }>;

/** Message key the frame uses to report its height. */
export const HEIGHT_MESSAGE = "spawn-html-height";
const MAX_HEIGHT = 2000;

const REPORTER = `<script>(function(){
  function send(){parent.postMessage({type:"${HEIGHT_MESSAGE}",height:document.documentElement.scrollHeight},"*");}
  addEventListener("load",send);
  if(typeof ResizeObserver!=="undefined"){new ResizeObserver(send).observe(document.documentElement);}
})();</script>`;

/**
 * The nonce the app's own scripts were served with, or "" when there is no
 * policy (the dev server, tests).
 */
export function pageNonce(doc: Document = document): string {
  const script = doc.querySelector<HTMLScriptElement>("script[nonce]");
  return script?.nonce || script?.getAttribute("nonce") || "";
}

/** Give every `<script>` in `html` the nonce, replacing any it came with. */
export function withNonce(html: string, nonce: string): string {
  if (nonce === "") return html;
  return html.replace(/<script\b([^>]*)>/gi, (_tag, attrs: string) => {
    const rest = attrs.replace(/\snonce\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    return `<script nonce="${nonce}"${rest}>`;
  });
}

/** The height a frame asked for, or null if the message is not one. */
export function reportedHeight(data: unknown): number | null {
  if (typeof data !== "object" || data === null) return null;
  const msg = data as { type?: unknown; height?: unknown };
  if (msg.type !== HEIGHT_MESSAGE || typeof msg.height !== "number") return null;
  if (!Number.isFinite(msg.height) || msg.height < 0) return null;
  return Math.min(Math.ceil(msg.height), MAX_HEIGHT);
}

export default function HtmlBlock(props: { payload: Html }) {
  let frame: HTMLIFrameElement | undefined;

  const doc = () => {
    const style = getComputedStyle(document.documentElement);
    const bg = style.getPropertyValue("--sp-plot-bg").trim();
    const fg = style.getPropertyValue("--sp-plot-fg").trim();
    const font = style.getPropertyValue("--sp-font-ui").trim();
    const size = style.getPropertyValue("--sp-font-size-ui").trim();
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;background:${bg};color:${fg};font-family:${font};font-size:${size};}
      table{border-collapse:collapse}td,th{padding:2px 8px}
    </style></head><body>${withNonce(props.payload.html + REPORTER, pageNonce())}</body></html>`;
  };

  const onMessage = (event: MessageEvent) => {
    if (!frame || event.source !== frame.contentWindow) return;
    const height = reportedHeight(event.data);
    if (height !== null) frame.style.height = `${height + 4}px`;
  };

  onMount(() => window.addEventListener("message", onMessage));
  onCleanup(() => window.removeEventListener("message", onMessage));

  return (
    <div class="sp-rich sp-rich--html">
      <iframe
        ref={(el) => (frame = el)}
        class="sp-rich__frame"
        sandbox="allow-scripts"
        srcdoc={doc()}
        title="html output"
      />
    </div>
  );
}
