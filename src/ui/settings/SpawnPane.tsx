/** What happens around a run. */
import { Show } from "solid-js";

import { projectSettings, updateProjectSettings } from "../../app/project";
import { settings, updateSettings } from "../../app/settings";
import { brood } from "../../app/state";
import { MAX_KEPT_RUNS, MAX_STORED_PROJECTS } from "../../spawn/runHistory";
import { Field, NumberInput, Select, Toggle } from "./Field";

export default function SpawnPane() {
  const spawn = () => settings().spawn;
  const set = (patch: Partial<ReturnType<typeof spawn>>) => void updateSettings({ spawn: patch });
  const run = () => settings().run;

  return (
    <div class="sp-settings-pane">
      <h2>Run</h2>
      <Toggle
        label="Save all files before running"
        hint="So the file on disk is the one you see."
        checked={spawn().saveBeforeSpawn}
        onChange={(v) => set({ saveBeforeSpawn: v })}
      />
      <Toggle
        label="Clear the output on each run"
        checked={spawn().clearOutputOnSpawn}
        onChange={(v) => set({ clearOutputOnSpawn: v })}
      />
      <Toggle
        label="Switch to the Metrics tab when metrics appear"
        checked={spawn().autoShowRunTab}
        onChange={(v) => set({ autoShowRunTab: v })}
      />
      <Toggle
        label="Notify when a run finishes while SPAWN is in the background"
        checked={spawn().notifyWhenDone}
        onChange={(v) => set({ notifyWhenDone: v })}
      />
      <Toggle
        label="Explain errors in plain words"
        hint="A short card in plain words for the most common errors, with a button when SPAWN can fix it (install a missing package, run from the project folder). Applies to Run and to the Interactive Console."
        checked={settings().output.explainErrors}
        onChange={(v) => void updateSettings({ output: { explainErrors: v } })}
      />
      <Field
        label="Folder the program runs in"
        hint='When your code opens a file by name, such as open("data.csv"), Python looks in this folder. Applies to Run and to cells in the Interactive Console alike.'
      >
        <Select
          value={run().workingDirectory}
          options={[
            { value: "file", label: "The file's own folder" },
            { value: "project", label: "The project folder" },
          ]}
          onChange={(v) => void updateSettings({ run: { workingDirectory: v } })}
        />
      </Field>
      <Show when={brood()}>
        <Field
          label="For this project"
          hint="Overrides the default above; saved in the project's own settings file."
        >
          <Select
            value={projectSettings().workingDirectory ?? "default"}
            options={[
              { value: "default", label: "Use the default" },
              { value: "file", label: "The file's own folder" },
              { value: "project", label: "The project folder" },
            ]}
            onChange={(v) =>
              void updateProjectSettings({ workingDirectory: v === "default" ? undefined : v })
            }
          />
        </Field>
      </Show>
      <h2>Interactive Console</h2>
      <Toggle
        label="Check new datasets for common problems"
        hint="After a cell runs, each new DataFrame or 2-D array gets a short report in the output: missing values, class imbalance, possible leakage, columns on very different scales, duplicate rows, constant and ID columns."
        checked={settings().console.datasetChecks}
        onChange={(v) => void updateSettings({ console: { datasetChecks: v } })}
      />
      <h2>Run panel</h2>
      <Field
        label="Runs to keep for comparison"
        hint={`SPAWN keeps this many finished runs for each project, with or without metrics, and they are still there after a restart. Older runs are forgotten. 0 keeps none; a lower number takes effect at the next run. Only the ${MAX_STORED_PROJECTS} most recently used projects keep their history.`}
      >
        <NumberInput
          value={run().keepRuns}
          min={0}
          max={MAX_KEPT_RUNS}
          onInput={(raw) => {
            const n = Number.parseInt(raw, 10);
            if (Number.isFinite(n)) void updateSettings({ run: { keepRuns: n } });
          }}
        />
      </Field>
      <Toggle
        label="Overlay previous runs on the live charts"
        hint="Dashed, muted lines behind the current run; toggle each one in the chart legend."
        checked={run().overlayPrevious}
        onChange={(v) => void updateSettings({ run: { overlayPrevious: v } })}
      />
      <Toggle
        label="Point out training problems above the charts"
        hint="Overfitting, a loss that became NaN or is exploding, a loss that stopped improving, a large train/validation gap: named in plain words, with a marker on the chart."
        checked={run().health}
        onChange={(v) => void updateSettings({ run: { health: v } })}
      />
      <h2>Check before submitting</h2>
      <Field
        label="Time limit in seconds"
        hint="The fresh run and the test run are each stopped after this long and reported as a note."
      >
        <NumberInput
          value={settings().check.timeoutSeconds}
          min={10}
          max={3600}
          onInput={(raw) => {
            const n = Number.parseInt(raw, 10);
            if (Number.isFinite(n)) void updateSettings({ check: { timeoutSeconds: n } });
          }}
        />
      </Field>
    </div>
  );
}
