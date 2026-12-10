/**
 * The "Omarchy" theme: SPAWN in the colours of whatever theme Omarchy is on.
 *
 * Omarchy writes the active palette to
 * `~/.local/state/omarchy/current/theme/colors.toml` as flat `name = "#hex"`
 * lines (background, foreground, accent, red, bright_blue, …). This turns
 * that palette into a SPAWN theme. Pure: text in, theme out. Reading the file
 * and noticing a switch is in store.ts.
 */
import { contrast } from "./contrast";
import type { Theme } from "./schema";

export const OMARCHY_THEME_NAME = "Omarchy";

/** Flat `key = "value"` lines; comments, tables and anything else are skipped. */
export function parseColorsToml(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"\s*(?:#.*)?$/.exec(line);
    if (m?.[1] && m[2] !== undefined) out[m[1]] = m[2].trim();
  }
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;

function rgba(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Build the theme, or null when the palette lacks the three colours nothing
 * can be guessed from. Fonts, spacing and radius come from `base` (SPAWN's
 * default theme): Omarchy's palette says nothing about them.
 */
export function omarchyTheme(palette: Record<string, string>, base: Theme): Theme | null {
  const get = (...keys: string[]): string | undefined => {
    for (const key of keys) {
      const value = palette[key];
      if (value && HEX.test(value)) return value;
    }
    return undefined;
  };
  const bg = get("background");
  const text = get("foreground");
  const accent = get("accent", "blue");
  if (!bg || !text || !accent) return null;

  /** The first candidate that is readable on the editor background. */
  const readable = (floor: number, ...candidates: Array<string | undefined>): string => {
    for (const c of candidates) {
      if (c && (contrast(c, bg) ?? 0) >= floor) return c;
    }
    return text;
  };

  const appearance: Theme["appearance"] =
    palette.mode === "light" || (palette.mode !== "dark" && (contrast(bg, "#000000") ?? 0) > 10)
      ? "light"
      : "dark";
  const fg = readable(4.5, get("bright_foreground"), text);
  const muted = readable(4.5, text, get("light_foreground"));
  const faint = readable(3, get("dark_foreground"), get("muted"), text);
  const panel = get("dark_background") ?? bg;
  const elevated = get("lighter_background") ?? bg;
  const selection = get("selection", "selection_background") ?? elevated;

  const red = readable(3, get("red"), get("bright_red"));
  const yellow = readable(3, get("yellow"), get("bright_yellow"));
  const green = readable(3, get("green"), get("bright_green"));
  const blue = readable(3, get("blue"), get("bright_blue"), accent);
  const cyan = readable(3, get("bright_cyan"), get("cyan"));
  const magenta = readable(3, get("bright_magenta"), get("magenta"));
  const orange = readable(3, get("bright_yellow"), get("orange"), get("yellow"));
  const quiet = readable(2.5, get("dark_foreground"), get("muted"), text);
  // Button text sits on the accent: whichever end of the palette reads there.
  // Palette colours first; plain white or black when neither reads well enough.
  const onAccent = [panel, fg, "#ffffff", "#000000"];
  const accentFg =
    onAccent.find((c) => (contrast(c, accent) ?? 0) >= 4.5) ??
    onAccent.reduce((a, b) => ((contrast(a, accent) ?? 0) >= (contrast(b, accent) ?? 0) ? a : b));

  return {
    ...base,
    name: OMARCHY_THEME_NAME,
    appearance,
    author: "Follows the current Omarchy theme",
    colors: {
      bg,
      bgPanel: panel,
      bgElevated: elevated,
      bgHover: elevated,
      bgActive: selection,
      fg,
      fgMuted: muted,
      fgFaint: faint,
      border: selection,
      accent,
      accentFg,
      selection: rgba(accent, 0.28),
      cursor: fg,
      lineHighlight: rgba(fg, appearance === "dark" ? 0.045 : 0.06),
      gutterFg: faint,
      gutterActiveFg: fg,
      matchingBracket: rgba(accent, 0.35),
      success: green,
      warning: yellow,
      croak: red,
      info: blue,
      stderr: yellow,
    },
    syntax: {
      keyword: { color: magenta },
      controlKeyword: { color: magenta },
      definitionKeyword: { color: magenta },
      moduleKeyword: { color: magenta },
      operator: { color: cyan },
      string: { color: green },
      docString: { color: quiet, fontStyle: "italic" },
      comment: { color: quiet, fontStyle: "italic" },
      number: { color: orange },
      bool: { color: orange },
      null: { color: orange },
      self: { color: red, fontStyle: "italic" },
      function: { color: blue },
      className: { color: cyan },
      typeName: { color: yellow },
      variableName: { color: fg },
      propertyName: { color: cyan },
      definition: { color: blue },
      decorator: { color: yellow },
      punctuation: { color: muted },
      bracket: { color: muted },
      invalid: { color: red, textDecoration: "underline" },
      escape: { color: cyan },
      regexp: { color: green },
    },
    plot: {
      background: panel,
      foreground: fg,
      grid: selection,
      series: [blue, orange, green, magenta, yellow, red, cyan],
    },
    filter: { editor: "", chrome: "", svg: "" },
  };
}
