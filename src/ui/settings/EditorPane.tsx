/** Editor behaviour: indentation, wrapping, gutters, autosave, save clean-ups. */
import { Show } from "solid-js";

import { chordLabel } from "../../app/keybindings";
import { settings, updateSettings } from "../../app/settings";
import { DIAGNOSTIC_LEVELS, LEVEL_LABELS } from "../../lsp/diagnostics";
import { lspDetail, lspStatus } from "../../lsp/server";
import { Field, NumberInput, Select, TextInput, Toggle } from "./Field";

export default function EditorPane() {
  const editor = () => settings().editor;
  const set = (patch: Partial<ReturnType<typeof editor>>) => void updateSettings({ editor: patch });

  return (
    <div class="sp-settings-pane">
      <h2>Editor</h2>

      <div class="sp-settings-row">
        <Field label="Indent size (spaces)" hint="How far the Tab key indents. Python code uses 4.">
          <NumberInput
            value={editor().tabSize}
            min={1}
            max={8}
            onInput={(v) => {
              const n = Number.parseInt(v, 10);
              if (Number.isFinite(n)) set({ tabSize: Math.min(8, Math.max(1, n)) });
            }}
          />
        </Field>
      </div>

      <Toggle
        label="Word wrap"
        hint={`Long lines continue on the next line instead of running off the screen. ${chordLabel("Alt-Z")} switches it too.`}
        checked={editor().wordWrap}
        onChange={(v) => set({ wordWrap: v })}
      />
      <Toggle
        label="Line numbers"
        checked={editor().lineNumbers}
        onChange={(v) => set({ lineNumbers: v })}
      />
      <Toggle
        label="Highlight the line the cursor is on"
        checked={editor().highlightActiveLine}
        onChange={(v) => set({ highlightActiveLine: v })}
      />
      <Toggle
        label="Show values beside the code"
        hint="After a run in the Interactive Console, show each assigned variable's shape or value at the end of its line."
        checked={editor().inlineValues}
        onChange={(v) => set({ inlineValues: v })}
      />

      <h3>Code help</h3>
      <p class="sp-settings__hint">
        Suggestions while you type, mistakes underlined, and a short description when you hover over
        a name. These come from a helper program called pyright. Status: {lspStatus()}
        {lspDetail() ? ` · ${lspDetail()}` : ""}
      </p>
      <Toggle
        label="Code help while you type"
        checked={settings().lsp.enabled}
        onChange={(v) => void updateSettings({ lsp: { enabled: v } })}
      />
      <Field label="Problems shown" hint="Essential keeps a beginner's editor free of noise.">
        <Select
          value={settings().lsp.diagnostics}
          options={DIAGNOSTIC_LEVELS.map((level) => ({ value: level, label: LEVEL_LABELS[level] }))}
          onChange={(v) => void updateSettings({ lsp: { diagnostics: v } })}
        />
      </Field>
      <Toggle
        label="Show function signatures while typing"
        hint="The popup listing a function's parameters after you type its opening bracket. When it is on, Escape hides it until the next bracket."
        checked={settings().lsp.signatureHelp}
        onChange={(v) => void updateSettings({ lsp: { signatureHelp: v } })}
      />
      <Toggle
        label="Download the code-help program automatically (pyright, through uv)"
        checked={settings().lsp.useUv}
        onChange={(v) => void updateSettings({ lsp: { useUv: v } })}
      />
      <p class="sp-settings__hint">
        The first run downloads pyright and its own Node.js into uv's cache (about 250 MB). Nothing
        is installed into your project.
      </p>
      <Field
        label="Advanced: where pyright-langserver is"
        hint="Leave empty unless you installed pyright yourself in an unusual place."
      >
        <TextInput
          value={settings().lsp.serverPath ?? ""}
          placeholder="auto"
          onInput={(v) => void updateSettings({ lsp: { serverPath: v.trim() ? v.trim() : null } })}
        />
      </Field>

      <h3>Saving</h3>

      <Field label="Autosave">
        <Select
          value={editor().autosave}
          options={[
            { value: "off", label: "Off" },
            { value: "afterDelay", label: "After a delay" },
            { value: "onFocusChange", label: "When switching tabs or windows" },
          ]}
          onChange={(v) => set({ autosave: v })}
        />
      </Field>
      <Show when={editor().autosave === "afterDelay"}>
        <Field label="Delay in milliseconds (1000 = 1 second)">
          <NumberInput
            value={editor().autosaveDelayMs}
            min={100}
            max={60_000}
            step={100}
            onInput={(v) => {
              const n = Number.parseInt(v, 10);
              // Out of range while typing ("2" on the way to "2000"): wait.
              if (Number.isFinite(n) && n >= 100 && n <= 60_000) set({ autosaveDelayMs: n });
            }}
          />
        </Field>
      </Show>
      <Toggle
        label="Remove spaces at the ends of lines when saving"
        checked={editor().trimTrailingWhitespace}
        onChange={(v) => set({ trimTrailingWhitespace: v })}
      />
      <Toggle
        label="End the file with an empty line when saving"
        checked={editor().insertFinalNewline}
        onChange={(v) => set({ insertFinalNewline: v })}
      />
    </div>
  );
}
