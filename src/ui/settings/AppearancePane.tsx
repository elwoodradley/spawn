/** Theme, fonts, sizes and zoom. Every change applies as you type. */
import { For } from "solid-js";

import { chordLabel } from "../../app/keybindings";
import { settings, updateSettings } from "../../app/settings";
import {
  MONO_FONT_SUGGESTIONS,
  parseOptionalFloat,
  parseOptionalInt,
  UI_FONT_SUGGESTIONS,
  zoomLabel,
} from "../../app/settingsHelpers";
import { currentTheme, selectTheme, themes } from "../../theme/store";
import { Field, NumberInput, TextInput, Toggle } from "./Field";

export default function AppearancePane() {
  const ui = () => settings().ui;
  const theme = () => currentTheme();

  const setFont = (key: "fontUi" | "fontMono", value: string) =>
    void updateSettings({ ui: { [key]: value.trim() === "" ? null : value } });
  // Applied on every keystroke, so a number on its way to being typed must
  // not be "corrected": the 1 of 14 would become 8, and 84 then 40.
  const setSize = (key: "sizeUi" | "sizeMono", raw: string) => {
    const size = parseOptionalInt(raw, 8, 40);
    if (size !== null && String(size) !== raw.trim()) return;
    void updateSettings({ ui: { [key]: size } });
  };

  return (
    <div class="sp-settings-pane">
      <h2>Appearance</h2>

      <Field
        label="Theme"
        hint="To add your own, see Where are my themes? under View › Theme in the menu."
      >
        <select
          class="sp-input"
          value={theme().name}
          onChange={(e) => selectTheme(e.currentTarget.value)}
        >
          <For each={themes()}>
            {(t) => (
              <option value={t.name} selected={t.name === theme().name}>
                {t.name} ({t.appearance})
              </option>
            )}
          </For>
        </select>
      </Field>

      <Toggle
        label="Show the SPAWN character"
        hint="The small face on the start page and beside your results. It shows whether a program is running, finished or stopped with an error."
        checked={ui().character}
        onChange={(v) => void updateSettings({ ui: { character: v } })}
      />

      <Field
        label="Font for menus and buttons"
        hint={`Leave empty for the theme's font (${theme().fonts.ui}).`}
      >
        <TextInput
          value={ui().fontUi ?? ""}
          placeholder={theme().fonts.ui}
          suggestions={UI_FONT_SUGGESTIONS}
          listId="sp-ui-fonts"
          onInput={(v) => setFont("fontUi", v)}
        />
      </Field>

      <Field
        label="Font for code"
        hint={`Used by the editor and output. Empty means the theme's (${theme().fonts.mono}).`}
      >
        <TextInput
          value={ui().fontMono ?? ""}
          placeholder={theme().fonts.mono}
          suggestions={MONO_FONT_SUGGESTIONS}
          listId="sp-mono-fonts"
          onInput={(v) => setFont("fontMono", v)}
        />
      </Field>

      <div class="sp-settings-row">
        <Field label="Text size: menus and buttons">
          <NumberInput
            value={ui().sizeUi}
            placeholder={String(theme().fonts.sizeUi)}
            min={8}
            max={40}
            onInput={(v) => setSize("sizeUi", v)}
          />
        </Field>
        <Field label="Text size: code">
          <NumberInput
            value={ui().sizeMono}
            placeholder={String(theme().fonts.sizeMono)}
            min={8}
            max={40}
            onInput={(v) => setSize("sizeMono", v)}
          />
        </Field>
        <Field label="Line spacing">
          <NumberInput
            value={ui().lineHeight}
            placeholder={String(theme().fonts.lineHeight)}
            min={1}
            max={3}
            step={0.05}
            onInput={(v) =>
              void updateSettings({ ui: { lineHeight: parseOptionalFloat(v, 1, 3) } })
            }
          />
        </Field>
      </div>

      <Field
        label={`Zoom ${zoomLabel(ui().zoom)}`}
        hint={`${chordLabel("Mod-=")} and ${chordLabel("Mod--")} change it anywhere.`}
      >
        <input
          class="sp-input sp-input--range"
          type="range"
          min={50}
          max={300}
          step={10}
          value={Math.round(ui().zoom * 100)}
          onInput={(e) =>
            void updateSettings({ ui: { zoom: Number(e.currentTarget.value) / 100 } })
          }
        />
      </Field>

      <div class="sp-settings-actions">
        <button
          class="sp-dialog__button"
          onClick={() =>
            void updateSettings({
              ui: {
                fontUi: null,
                fontMono: null,
                sizeUi: null,
                sizeMono: null,
                lineHeight: null,
                zoom: 1,
              },
            })
          }
        >
          Reset to theme
        </button>
      </div>
    </div>
  );
}
