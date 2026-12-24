/**
 * Status bar: the environment awareness strip. Brood and spawn state on the
 * left; cursor, ML stack, device, memory, interpreter, uv, and theme on the
 * right. Everything here is always visible, never buried in a popup.
 */
import { Show } from "solid-js";

import { runCommand } from "../app/commands";
import { settings } from "../app/settings";
import { activeFilePath, brood } from "../app/state";
import { cursorPosition } from "../editor/documents";
import { isOverLineLength, lineLengthLabel, lineLengthSummary } from "../editor/lineLength";
import Metamorphosis from "../env/Metamorphosis";
import {
  interpreterInfo,
  interpreterWarning,
  memory,
  mlError,
  mlInfo,
  mlProbing,
  refreshMlInfo,
  selectedCandidate,
  selectedInterpreter,
  SOURCE_LABELS,
  toggleMetamorphosis,
  uvAvailable,
} from "../env/store";
import { baseName, type MlInfo } from "../ipc";
import { formatBytes } from "../output/chart";
import { isViewerPath } from "../viewer/docx";
import { poolStatus } from "../pool/client";
import { lspDetail, lspStatus } from "../lsp/server";
import { poolClickCommand, poolLabel, poolTitle } from "../pool/status";
import { outputSource, elapsedMs, outcome, spawnStatus } from "../spawn/controller";
import { currentTheme } from "../theme/store";
import FindInFiles from "./FindInFiles";
import QuickOpen from "./QuickOpen";
import "./StatusBar.css";

/** `2.9.0+cu126` -> `2.9` */
export function shortVersion(version: string): string {
  const [core] = version.split("+");
  return (core ?? version).split(".").slice(0, 2).join(".");
}

export function shortDeviceName(name: string): string {
  return name
    .replace(/^NVIDIA\s+/i, "")
    .replace(/^GeForce\s+/i, "")
    .trim();
}

export function torchLabel(info: MlInfo): string {
  if (!info.torch) return "";
  const parts = [`torch ${shortVersion(info.torch)}`];
  if (info.device) parts.push(info.device);
  if (info.device === "cuda") {
    if (info.deviceName) parts.push(shortDeviceName(info.deviceName));
    if (info.gpuMemUsed !== null && info.gpuMemTotal !== null) {
      parts.push(`${formatBytes(info.gpuMemUsed)}/${formatBytes(info.gpuMemTotal)} GB`);
    }
  }
  return parts.join(" · ");
}

function mlTitle(info: MlInfo): string {
  const lines = [
    `numpy ${info.numpy ?? "not installed"}`,
    `pandas ${info.pandas ?? "not installed"}`,
    `torch ${info.torch ?? "not installed"}`,
    `jax ${info.jax ?? "not installed"}`,
  ];
  if (info.torch) {
    lines.push(`device ${info.device ?? "?"}${info.deviceName ? ` (${info.deviceName})` : ""}`);
    if (info.cuda) lines.push(`cuda ${info.cuda}`);
  }
  return `${lines.join("\n")}\nClick to check again`;
}

type LspState = ReturnType<typeof lspStatus>;

/** pyright is the program behind it; the status bar says what it does. */
const CODE_HELP_LABELS: Record<LspState, string> = {
  off: "off",
  missing: "not set up",
  starting: "starting",
  ready: "on",
  error: "stopped",
};

const CODE_HELP_TITLES: Record<LspState, string> = {
  off: "Suggestions while you type and underlined mistakes are turned off in Settings.\nClick to open Code help settings.",
  missing:
    "Suggestions while you type and underlined mistakes need a helper program called pyright, which is not installed.\nClick to set it up in Settings.",
  starting: "Code help (pyright) is starting.",
  ready:
    "Code help is on: suggestions while you type, and mistakes underlined (by a program called pyright).\nClick to restart it.",
  error: "Code help (pyright) stopped unexpectedly.\nClick to start it again.",
};

export default function StatusBar() {
  const spawnLabel = () => {
    if (spawnStatus() === "running") return `running · ${(elapsedMs() / 1000).toFixed(1)}s`;
    const source = outputSource();
    if (source) return source.label || "ready to run";
    switch (outcome()) {
      case "ok":
        return "finished";
      case "croak":
        return "ended with an error";
      case "stopped":
        return "stopped";
      default:
        return "ready to run";
    }
  };

  const interpreterLabel = () => {
    const path = selectedInterpreter();
    if (!path) return "Python not found";
    const info = interpreterInfo();
    const source = selectedCandidate()?.source;
    const version = info ? `Python ${info.version}` : baseName(path);
    return source ? `${version} · ${SOURCE_LABELS[source]}` : version;
  };

  // The editor keeps its last code file underneath a document tab, so the
  // cursor it reports is only shown while a text editor is what is showing.
  const editorCursor = () => {
    const path = activeFilePath();
    return path !== null && !isViewerPath(path) ? cursorPosition() : null;
  };
  const lineReference = () => settings().editor.lineLengthReference;

  return (
    <footer
      class="sp-statusbar sp-no-print"
      classList={{ [`is-${outputSource() ? "none" : outcome()}`]: true }}
    >
      <div class="sp-statusbar__group">
        <button
          class="sp-statusbar__item sp-statusbar__button sp-statusbar__item--detail"
          title={brood() ? `${brood()}\nClick to open another project` : "Open a project"}
          onClick={() => void runCommand("brood.open")}
        >
          {brood() ? baseName(brood() ?? "") : "No project"}
        </button>
        <button
          class="sp-statusbar__item sp-statusbar__button sp-statusbar__pool"
          classList={{ [`is-${poolStatus()}`]: true }}
          title={poolTitle()}
          onClick={() => void runCommand(poolClickCommand())}
        >
          <span class="sp-statusbar__dot" aria-hidden="true" />
          {poolLabel()}
        </button>
        <button
          class="sp-statusbar__item sp-statusbar__button sp-statusbar__lsp sp-statusbar__item--detail"
          classList={{ [`is-${lspStatus()}`]: true }}
          title={`${CODE_HELP_TITLES[lspStatus()]}${lspDetail() ? `\n${lspDetail()}` : ""}`}
          onClick={() =>
            void runCommand(
              lspStatus() === "missing" || lspStatus() === "off"
                ? "settings.codeHelp"
                : "lsp.restart",
            )
          }
        >
          <span class="sp-statusbar__dot" aria-hidden="true" />
          {`Code help: ${CODE_HELP_LABELS[lspStatus()]}`}
        </button>
        <button
          class="sp-statusbar__item sp-statusbar__button sp-statusbar__spawn"
          classList={{ "is-running": spawnStatus() === "running" }}
          title="Show or hide the results"
          onClick={() => void runCommand("view.toggleOutput")}
        >
          {spawnLabel()}
        </button>
      </div>
      <div class="sp-statusbar__group">
        <Show when={editorCursor()}>
          {(pos) => (
            <button
              class="sp-statusbar__item sp-statusbar__button"
              title={`${lineLengthSummary(pos().lineLength, lineReference())}\nClick to go to a line`}
              aria-label={`Line ${pos().line}, column ${pos().col}. ${lineLengthSummary(pos().lineLength, lineReference())} Go to line`}
              onClick={() => void runCommand("edit.gotoLine")}
            >
              Ln {pos().line}, Col {pos().col} ·{" "}
              <span
                class="sp-statusbar__chars"
                classList={{
                  "is-over": isOverLineLength(pos().lineLength, lineReference()),
                }}
              >
                {lineLengthLabel(pos().lineLength)}
              </span>
            </button>
          )}
        </Show>
        <MlItems />
        <Show when={memory()}>
          {(mem) => (
            <span
              class="sp-statusbar__item sp-statusbar__item--extra"
              title="How much of this computer's memory is in use"
            >
              Memory {formatBytes(mem().used)}/{formatBytes(mem().total)} GB
            </span>
          )}
        </Show>
        <button
          class="sp-statusbar__item sp-statusbar__button"
          classList={{ "is-warning": interpreterWarning() !== null }}
          title={`${interpreterWarning() ?? selectedInterpreter() ?? "No Python chosen yet"}\nClick to choose which Python runs your programs`}
          onClick={() => toggleMetamorphosis()}
        >
          {interpreterWarning() ? "⚠ " : ""}
          {interpreterLabel()}
        </button>
        <Show when={uvAvailable()}>
          {(uv) => (
            <span
              class="sp-statusbar__item sp-statusbar__badge sp-statusbar__item--extra"
              title={`uv is installed (${uv()}). SPAWN uses it to set up projects and install packages.`}
            >
              uv
            </span>
          )}
        </Show>
        <button
          class="sp-statusbar__item sp-statusbar__button sp-statusbar__item--extra"
          title="Choose a theme"
          onClick={() => void runCommand("theme.pick")}
        >
          {currentTheme().name}
        </button>
      </div>
      <Metamorphosis />
      <QuickOpen />
      <FindInFiles />
    </footer>
  );
}

function MlItems() {
  return (
    <>
      <Show when={mlProbing()}>
        <span
          class="sp-statusbar__item sp-statusbar__probing sp-statusbar__item--detail"
          title="Checking which data and machine-learning packages this Python has"
        >
          <span class="sp-statusbar__spinner" /> checking packages
        </span>
      </Show>
      <Show when={!mlProbing() && mlError()}>
        {(err) => (
          <button
            class="sp-statusbar__item sp-statusbar__button is-warning"
            title={`${err()}\nClick to retry`}
            onClick={() => void refreshMlInfo()}
          >
            Packages: could not check
          </button>
        )}
      </Show>
      <Show when={!mlProbing() && mlInfo()}>
        {(info) => (
          <>
            <Show when={info().numpy}>
              {(v) => (
                <span class="sp-statusbar__item sp-statusbar__item--extra" title={mlTitle(info())}>
                  numpy {shortVersion(v())}
                </span>
              )}
            </Show>
            <Show when={info().torch || info().jax}>
              <button
                class="sp-statusbar__item sp-statusbar__button sp-statusbar__item--detail"
                title={mlTitle(info())}
                onClick={() => void refreshMlInfo()}
              >
                <Show
                  when={info().torch}
                  fallback={info().jax ? `jax ${shortVersion(info().jax ?? "")}` : ""}
                >
                  {torchLabel(info())}
                </Show>
              </button>
            </Show>
          </>
        )}
      </Show>
    </>
  );
}
