/**
 * A slim notice above the editor when the file showing is not part of the
 * open project. Such a file runs with the project's Python and from the
 * project's settings, which is easy to miss and a common reason for "but I
 * installed pandas": the file's own folder may have its own environment.
 * The notice says which Python will be used and offers the other choice.
 */
import { Show } from "solid-js";

import {
  interpreterInfo,
  selectedCandidate,
  selectedInterpreter,
  SOURCE_LABELS,
} from "../env/store";
import { baseName, dirName } from "../ipc";
import { isViewerPath } from "../viewer/docx";
import "../lsp/MissingBanner.css";
import { activeFilePath, brood, openBrood } from "./state";

/** Is `file` outside the project folder `root`? */
export function outsideProject(file: string | null, root: string | null): boolean {
  if (file === null || root === null) return false;
  return !(file.startsWith(`${root}/`) || file.startsWith(`${root}\\`));
}

export default function OutsideBanner() {
  const file = () => activeFilePath();
  const visible = () => {
    const path = file();
    return path !== null && !isViewerPath(path) && outsideProject(path, brood());
  };
  const python = () => {
    const info = interpreterInfo();
    const source = selectedCandidate()?.source;
    const version = info ? `Python ${info.version}` : baseName(selectedInterpreter() ?? "Python");
    return source ? `${version} · ${SOURCE_LABELS[source]}` : version;
  };

  return (
    <Show when={visible()}>
      <div class="sp-missing sp-chrome sp-no-print" role="status">
        <span class="sp-missing__text">
          {baseName(file() ?? "")} is not part of the project {baseName(brood() ?? "")}. It will run
          with this project's Python ({python()}).
        </span>
        <span class="sp-missing__actions">
          <button
            class="sp-missing__btn is-primary"
            title="Make this file's folder the project. It then uses that folder's own Python and settings."
            onClick={() => {
              const path = file();
              if (path) openBrood(dirName(path));
            }}
          >
            Open its folder as the project
          </button>
        </span>
      </div>
    </Show>
  );
}
