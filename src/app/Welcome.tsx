/** The start page: what the window shows before a project or file is open. */
import { For, Show } from "solid-js";

import { baseName, dirName } from "../ipc";
import Character from "../ui/Character";
import Icon, { type IconName } from "../ui/Icon";
import { runCommand } from "./commands";
import { openExamples, type ExampleSet } from "./examples";
import { chordLabel } from "./keybindings";
import { recentBroods, recentFiles } from "./recent";
import { settings } from "./settings";
import { openFile, openRecentBrood } from "./state";
import { croakToast } from "./toast";
import "./Welcome.css";

function Start(props: { icon: IconName; title: string; hint: string; onPick: () => void }) {
  return (
    <button class="sp-welcome__start" onClick={() => props.onPick()}>
      <Icon name={props.icon} size={20} />
      <span class="sp-welcome__start-text">
        <span class="sp-welcome__start-title">{props.title}</span>
        <span class="sp-welcome__start-hint">{props.hint}</span>
      </span>
    </button>
  );
}

function tryExamples(set: ExampleSet): void {
  openExamples(set).catch((err: unknown) => {
    croakToast(`Could not open the examples: ${err instanceof Error ? err.message : String(err)}`);
  });
}

interface Recent {
  path: string;
  open: () => void;
}

/** Recent files first (that is what "continue" means), then recent projects. */
function recents(): Recent[] {
  const files = recentFiles().map((path) => ({ path, open: () => void openFile(path) }));
  const projects = recentBroods().map((path) => ({
    path,
    open: () => void openRecentBrood(path),
  }));
  return [...files, ...projects].slice(0, 6);
}

const TIPS: ReadonlyArray<[string, string]> = [
  ["Run the current file", "F5"],
  ["Search all commands", "Mod-Shift-P"],
  ["Settings", "Mod-,"],
];

export default function Welcome() {
  return (
    <div class="sp-welcome sp-chrome sp-no-print">
      <div class="sp-welcome__page">
        <header class="sp-welcome__hero">
          <div class="sp-welcome__title">
            <Show when={settings().ui.character}>
              <Character state="idle" size={44} decorative />
            </Show>
            <h1>SPAWN</h1>
          </div>
          <p>Write Python and see what it does.</p>
        </header>
        <div class="sp-welcome__starts">
          <Start
            icon="file-plus"
            title="New file"
            hint="Start with an empty Python file"
            onPick={() => void runCommand("file.new")}
          />
          <Start
            icon="file"
            title="Open a file"
            hint="Choose a Python file or handout"
            onPick={() => void runCommand("file.open")}
          />
          <Start
            icon="folder-open"
            title="Open a project"
            hint="A folder of your own code"
            onPick={() => void runCommand("brood.open")}
          />
        </div>
        <section class="sp-welcome__examples" aria-labelledby="sp-welcome-examples">
          <h2 id="sp-welcome-examples">Try an example</h2>
          <div class="sp-welcome__starts">
            <Start
              icon="play"
              title="Python basics"
              hint="Nine short programs, from Hello onwards"
              onPick={() => tryExamples("basics")}
            />
            <Start
              icon="play"
              title="My first model"
              hint="Five exercises: look at a small table, fix it, train a model on it"
              onPick={() => tryExamples("firstModel")}
            />
          </div>
        </section>
        <Show when={recents().length > 0}>
          <section class="sp-welcome__recent">
            <h2>Continue</h2>
            <ul>
              <For each={recents()}>
                {(item) => (
                  <li>
                    <button class="sp-welcome__link" title={item.path} onClick={item.open}>
                      <span class="sp-welcome__name">{baseName(item.path)}</span>
                      <span class="sp-welcome__dir">{dirName(item.path)}</span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </section>
        </Show>
        <p class="sp-welcome__tips">
          <For each={TIPS}>
            {([what, chord]) => (
              <span>
                {what} <kbd>{chordLabel(chord)}</kbd>
              </span>
            )}
          </For>
        </p>
        <p class="sp-welcome-hint">You can also drop a file or folder onto this window.</p>
      </div>
    </div>
  );
}
