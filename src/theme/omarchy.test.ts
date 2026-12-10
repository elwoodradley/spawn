import { describe, expect, it } from "vitest";

import { defaultTheme } from "./builtin";
import { contrast } from "./contrast";
import { OMARCHY_THEME_NAME, omarchyTheme, parseColorsToml } from "./omarchy";
import { Colors, SYNTAX_KEYS } from "./schema";

/** colors.toml as Omarchy 4.6 writes it for Tokyo Night. */
const TOKYO_NIGHT = `mode = "dark"

accent = "#7aa2f7"
selection = "#292e42"
muted = "#414868"

background = "#1a1b26"
dark_background = "#13141c"
darker_background = "#0e0e14"
lighter_background = "#24283b"

foreground = "#a9b1d6"
dark_foreground = "#565f89"
light_foreground = "#b4bee6"
bright_foreground = "#c0caf5"

red = "#f7768e"
yellow = "#e0af68"
orange = "#eb927b"
green = "#9ece6a"
cyan = "#449dab"
blue = "#7aa2f7"
magenta = "#ad8ee6"

bright_red = "#ff7a93"
bright_yellow = "#ff9e64"
bright_green = "#b9f27c"
bright_cyan = "#0db9d7"
bright_blue = "#7da6ff"
bright_magenta = "#bb9af7"
`;

const LIGHT = `mode = "light"
accent = "#1e66f5"
background = "#eff1f5"
foreground = "#4c4f69"
red = "#d20f39"
green = "#40a02b"
yellow = "#df8e1d"
blue = "#1e66f5"
`;

function ratio(a: string, b: string): number {
  return contrast(a, b) ?? 0;
}

describe("colors.toml", () => {
  it("reads flat string keys and skips everything else", () => {
    const p = parseColorsToml(
      `# palette\nmode = "dark"\n[table]\naccent = "#7aa2f7" # blue\nn = 3\n`,
    );
    expect(p).toEqual({ mode: "dark", accent: "#7aa2f7" });
  });
});

describe("the Omarchy theme", () => {
  it("takes its colours from the palette and the rest from the base theme", () => {
    const theme = omarchyTheme(parseColorsToml(TOKYO_NIGHT), defaultTheme);
    expect(theme?.name).toBe(OMARCHY_THEME_NAME);
    expect(theme?.appearance).toBe("dark");
    expect(theme?.colors.bg).toBe("#1a1b26");
    expect(theme?.colors.accent).toBe("#7aa2f7");
    expect(theme?.colors.croak).toBe("#f7768e");
    expect(theme?.fonts).toEqual(defaultTheme.fonts);
    expect(Colors.safeParse(theme?.colors).success).toBe(true);
  });

  it("meets the floor the shipped themes are held to", () => {
    for (const source of [TOKYO_NIGHT, LIGHT]) {
      const theme = omarchyTheme(parseColorsToml(source), defaultTheme);
      if (!theme) throw new Error("no theme");
      const c = theme.colors;
      expect(ratio(c.fg, c.bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.accentFg, c.accent)).toBeGreaterThanOrEqual(4.5);
      for (const key of SYNTAX_KEYS) {
        const color = theme.syntax[key]?.color;
        if (color) expect(ratio(color, c.bg), `syntax.${key}`).toBeGreaterThanOrEqual(2.5);
      }
    }
  });

  it("copes with a sparse light palette", () => {
    const theme = omarchyTheme(parseColorsToml(LIGHT), defaultTheme);
    expect(theme?.appearance).toBe("light");
    // No dark_foreground in the palette: quiet text falls back to readable text.
    expect(theme?.colors.fgFaint).toBe("#4c4f69");
  });

  it("gives up without a background, text colour and accent", () => {
    expect(omarchyTheme({ background: "#000000" }, defaultTheme)).toBeNull();
    expect(
      omarchyTheme({ background: "nope", foreground: "#fff", accent: "#f00" }, defaultTheme),
    ).toBeNull();
  });
});
