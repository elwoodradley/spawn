/**
 * Word documents as readable HTML. mammoth converts the .docx structure
 * (headings, lists, tables, emphasis, images, code-styled runs) into clean
 * markup; DOMPurify then strips anything that is not plain content, so a
 * handout can never run script or reach the app.
 */
import DOMPurify from "dompurify";
import mammoth from "mammoth";
import { prepareEquations } from "./equations";

/** Extensions the viewer opens instead of the editor. */
export const VIEWER_EXTENSIONS = new Set(["docx"]);

export function isViewerPath(path: string | null): boolean {
  if (!path) return false;
  const dot = path.lastIndexOf(".");
  return dot !== -1 && VIEWER_EXTENSIONS.has(path.slice(dot + 1).toLowerCase());
}

const highlightColors = [
  "black",
  "blue",
  "cyan",
  "green",
  "magenta",
  "red",
  "yellow",
  "white",
  "darkBlue",
  "darkCyan",
  "darkGreen",
  "darkMagenta",
  "darkRed",
  "darkYellow",
  "darkGray",
  "lightGray",
];

/**
 * Word styles that should read as code. Course handouts put pseudocode in
 * "Code", "Source Code" or "HTML Preformatted"; mammoth's default map knows
 * none of them.
 */
const STYLE_MAP = [
  ...highlightColors.map(
    (color) => `highlight[color='${color}'] => span.sp-docx-highlight.sp-hl-${color}`,
  ),
  "highlight => span.sp-docx-highlight",
  "p[style-name='Code'] => pre.sp-docx-code:separator('\\n')",
  "p[style-name='Source Code'] => pre.sp-docx-code:separator('\\n')",
  "p[style-name='HTML Preformatted'] => pre.sp-docx-code:separator('\\n')",
  "p[style-name='Preformatted Text'] => pre.sp-docx-code:separator('\\n')",
  "p[style-name='Pseudocode'] => pre.sp-docx-code:separator('\\n')",
  "r[style-name='Code Char'] => code",
  "r[style-name='Source Code Char'] => code",
  "r[style-name='HTML Code'] => code",
  "p[style-name='Title'] => h1.sp-docx-title:fresh",
  "p[style-name='Subtitle'] => p.sp-docx-subtitle:fresh",
  "p[style-name='Quote'] => blockquote:fresh",
  "p[style-name='Intense Quote'] => blockquote:fresh",
];

export interface DocxResult {
  html: string;
  /** Conversion notes mammoth raised (unsupported features), deduplicated. */
  warnings: string[];
  multipleHighlights?: boolean;
}

export async function docxToHtml(bytes: ArrayBuffer): Promise<DocxResult> {
  const prepared = await prepareEquations(bytes);
  const result = await mammoth.convertToHtml(
    { arrayBuffer: prepared.bytes },
    { styleMap: STYLE_MAP, includeDefaultStyleMap: true, ignoreEmptyParagraphs: true },
  );
  const warnings = [...new Set(result.messages.map((m) => m.message))];
  if (prepared.missing)
    warnings.unshift(
      "Some equations need Word. Look for the notes in the text and check the original handout.",
    );
  const html = sanitize(result.value);
  if (!html.includes("sp-docx-highlight")) return { html, warnings };
  // Use named labels for colour-coded instructions without changing the
  // underlying searchable, copyable text or using Word's contrast choices.
  const template = document.createElement("template");
  template.innerHTML = html;
  const colors = new Set<string>();
  const spans = template.content.querySelectorAll<HTMLElement>(".sp-docx-highlight");
  for (const span of spans) {
    const color = highlightColors.find((c) => span.classList.contains("sp-hl-" + c));
    if (!color) continue;
    const label = color.replace(/([A-Z])/g, " $1").toLowerCase();
    colors.add(label);
    span.dataset.highlight = label;
    span.title = "Word highlight: " + label;
  }
  if (colors.size > 1) {
    // Mammoth can split one phrase around bold text or a hyperlink.
    // Walk the rendered text in order so unmarked words break a phrase.
    let previous: HTMLElement | null = null;
    const walker = document.createTreeWalker(
      template.content,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if ((node as Element).matches("p,li,td,th,h1,h2,h3,h4,h5,h6,pre,br,img,blockquote"))
          previous = null;
        continue;
      }
      const current: HTMLElement | null =
        node.parentElement?.closest<HTMLElement>(".sp-docx-highlight") ?? null;
      if (current && current !== previous) {
        if (current.dataset.highlight !== previous?.dataset.highlight || !previous)
          current.classList.add("sp-hl-labelled");
        else if (current.closest("pre,code")) {
          previous.classList.remove("sp-hl-labelled");
          current.classList.add("sp-hl-labelled");
        }
      }
      previous = current;
    }
  }
  return { html: template.innerHTML, warnings, multipleHighlights: colors.size > 1 };
}

/**
 * Keep content markup, links and embedded images; drop everything else.
 * An image must be embedded in the file (a `data:` URI): one fetched from
 * the internet would tell its server when, and from where, the handout was
 * opened. Links may still point to the web; they only load when clicked.
 */
export function sanitize(html: string): string {
  DOMPurify.addHook("uponSanitizeAttribute", embeddedImagesOnly);
  try {
    return DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|data:image\/)/i,
      FORBID_TAGS: ["style", "form", "input", "button", "iframe", "object", "embed"],
      FORBID_ATTR: ["style", "onerror", "onload", "srcset"],
      ADD_ATTR: ["target"],
    });
  } finally {
    DOMPurify.removeHook("uponSanitizeAttribute");
  }
}

function embeddedImagesOnly(
  _node: Element,
  data: { attrName: string; attrValue: string; keepAttr: boolean },
): void {
  if (data.attrName === "src" && !/^data:image\//i.test(data.attrValue.trim())) {
    data.keepAttr = false;
  }
}
