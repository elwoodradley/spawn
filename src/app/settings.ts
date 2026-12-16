/**
 * User settings: one typed, validated object persisted under the `settings`
 * key of the store. Every module reads `settings()` reactively and writes
 * through `updateSettings`, so the Settings dialog, keyboard commands and
 * menus all agree.
 *
 * Fonts and sizes here are *overrides*: `null` means "use the theme's value".
 */
import { createSignal } from "solid-js";
import { z } from "zod";

import { getSetting, setSetting } from "../ipc";

const STORE_KEY = "settings";

export const RunPattern = z.object({
  name: z.string().min(1).max(24),
  regex: z.string().min(1),
});
export type RunPattern = z.infer<typeof RunPattern>;

export const SettingsSchema = z.object({
  ui: z
    .object({
      /** UI font family override, or null for the theme's font. */
      fontUi: z.string().nullable().default(null),
      /** Editor and output font family override, or null for the theme's. */
      fontMono: z.string().nullable().default(null),
      /** Pixel size overrides, or null for the theme's sizes. */
      sizeUi: z.number().int().min(8).max(40).nullable().default(null),
      sizeMono: z.number().int().min(8).max(40).nullable().default(null),
      lineHeight: z.number().min(1).max(3).nullable().default(null),
      /** Multiplies every font size; changed with Mod-= / Mod-- / Mod-0. */
      zoom: z.number().min(0.5).max(3).default(1),
      /** Show the SPAWN character on the start page and beside run results. */
      character: z.boolean().default(true),
    })
    .prefault({}),
  editor: z
    .object({
      tabSize: z.number().int().min(1).max(8).default(4),
      wordWrap: z.boolean().default(false),
      lineNumbers: z.boolean().default(true),
      highlightActiveLine: z.boolean().default(true),
      autosave: z.enum(["off", "afterDelay", "onFocusChange"]).default("off"),
      autosaveDelayMs: z.number().int().min(100).max(60_000).default(1000),
      trimTrailingWhitespace: z.boolean().default(false),
      insertFinalNewline: z.boolean().default(true),
      /** Faint values at the end of assignment lines after an Interactive Console run. */
      inlineValues: z.boolean().default(true),
      /**
       * A line length to compare the current line with in the status bar
       * (79, 89, 99 or any positive integer); null is off. Information only:
       * it never wraps, edits or flags anything.
       */
      lineLengthReference: z.number().int().min(1).max(9999).nullable().default(null),
    })
    .prefault({}),
  nudges: z
    .object({
      /** Ids of one-line suggestions the user never wants to see again. */
      dismissed: z.array(z.string()).default([]),
    })
    .prefault({}),
  spawn: z
    .object({
      saveBeforeSpawn: z.boolean().default(true),
      // On by default: an old error left above a new run reads as the new run
      // failing too.
      clearOutputOnSpawn: z.boolean().default(true),
      autoShowRunTab: z.boolean().default(true),
      /** Desktop notification when a spawn ends while SPAWN is not focused. */
      notifyWhenDone: z.boolean().default(true),
    })
    .prefault({}),
  console: z
    .object({
      /** After a cell runs, report common data problems in each new DataFrame or 2-D array. */
      datasetChecks: z.boolean().default(true),
    })
    .prefault({}),
  output: z
    .object({
      /** Show the plain-words card with a fix button under a traceback. */
      explainErrors: z.boolean().default(true),
    })
    .prefault({}),
  lsp: z
    .object({
      /** Language intelligence via pyright. Off means a plain editor. */
      enabled: z.boolean().default(true),
      diagnostics: z.enum(["essential", "standard", "strict"]).default("essential"),
      /** The parameter popup shown while typing a call, e.g. after `print(`. */
      signatureHelp: z.boolean().default(true),
      /** Explicit path to a `pyright-langserver`; null means find one. */
      serverPath: z.string().nullable().default(null),
      /** The user agreed to run pyright through uv (downloads on first use). */
      useUv: z.boolean().default(false),
      /** The "pyright isn't installed" banner was dismissed. */
      dismissedMissingNotice: z.boolean().default(false),
    })
    .prefault({}),
  run: z
    .object({
      patterns: z.array(RunPattern).default([]),
      /** Finished runs kept for comparison in the run panel. */
      keepRuns: z.number().int().min(0).max(20).default(5),
      /** Draw the previous runs' curves behind the live one. */
      overlayPrevious: z.boolean().default(true),
      /** Point out overfitting, NaN, exploding or stalled loss above the charts. */
      health: z.boolean().default(true),
      /**
       * Where a run starts: the file's own folder (what `python file.py` from
       * a terminal does) or the project root. A project can override it.
       */
      workingDirectory: z.enum(["file", "project"]).default("file"),
    })
    .prefault({}),
  check: z
    .object({
      /** Check Before Submitting stops a fresh run or a test run after this long. */
      timeoutSeconds: z.number().int().min(10).max(3600).default(120),
    })
    .prefault({}),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({});

const [settings, setSettingsSignal] = createSignal<Settings>(DEFAULT_SETTINGS);
export { settings };

/** Accept whatever is on disk; a malformed field falls back to its default. */
export function normalizeSettings(input: unknown): Settings {
  const direct = SettingsSchema.safeParse(input);
  if (direct.success) return direct.data;
  // Salvage field by field so one bad value (say, an option from a newer
  // version) resets only itself, not its whole section or everything.
  const raw = isPlainObject(input) ? input : {};
  const salvaged: Record<string, unknown> = {};
  for (const key of Object.keys(SettingsSchema.shape) as (keyof Settings)[]) {
    const schema = SettingsSchema.shape[key];
    const section = schema.safeParse(raw[key]);
    if (section.success) {
      salvaged[key] = section.data;
      continue;
    }
    const rawSection = isPlainObject(raw[key]) ? raw[key] : {};
    const fields: Record<string, unknown> = {};
    for (const [name, field] of Object.entries(schema.unwrap().shape)) {
      const parsed = (field as z.ZodType).safeParse(rawSection[name]);
      if (parsed.success) fields[name] = parsed.data;
    }
    const rebuilt = schema.safeParse(fields);
    salvaged[key] = rebuilt.success ? rebuilt.data : DEFAULT_SETTINGS[key];
  }
  return SettingsSchema.parse(salvaged);
}

export async function loadSettings(): Promise<Settings> {
  const loaded = normalizeSettings(await getSetting<unknown>(STORE_KEY, null));
  setSettingsSignal(loaded);
  return loaded;
}

/** Deep-merge a partial update, validate, persist, and notify readers. */
export async function updateSettings(patch: DeepPartial<Settings>): Promise<Settings> {
  const next = normalizeSettings(merge(settings(), patch));
  setSettingsSignal(next);
  await setSetting(STORE_KEY, next);
  return next;
}

export async function resetSettings(): Promise<void> {
  setSettingsSignal(DEFAULT_SETTINGS);
  await setSetting(STORE_KEY, DEFAULT_SETTINGS);
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly unknown[]
    ? T[K]
    : T[K] extends object | null
      ? DeepPartial<NonNullable<T[K]>> | null
      : T[K];
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function merge<T>(base: T, patch: DeepPartial<T>): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return (patch ?? base) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const current = base[key];
    out[key] =
      isPlainObject(current) && isPlainObject(value)
        ? merge(current, value as DeepPartial<typeof current>)
        : value;
  }
  return out as T;
}
