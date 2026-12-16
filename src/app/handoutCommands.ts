/** Pin Handout as commands, so the palette and the keyboard reach it too. */
import { isViewerPath } from "../viewer/docx";
import { registerCommands, type Command } from "./commands";
import {
  HANDOUT_STEP,
  handoutCollapsed,
  handoutWidth,
  pinHandout,
  pinnedHandout,
  setHandoutCollapsed,
  setHandoutWidth,
  unpinHandout,
} from "./handout";
import { activeFilePath, tabs } from "./state";

/** The width the handout and the code share. */
function workWidth(): number {
  const center = typeof document === "undefined" ? null : document.querySelector(".sp-center");
  return center instanceof HTMLElement && center.clientWidth > 0
    ? center.clientWidth
    : (globalThis.innerWidth ?? 1280);
}

/** The document Pin Handout would pin: the one showing, else the only one open. */
export function handoutToPin(active: string | null, open: readonly string[]): string | null {
  if (active !== null && isViewerPath(active)) return active;
  const documents = open.filter((path) => isViewerPath(path));
  return documents.length === 1 ? (documents[0] ?? null) : null;
}

const candidate = () =>
  handoutToPin(
    activeFilePath(),
    tabs().map((t) => t.path),
  );

const commands: Command[] = [
  {
    id: "handout.pin",
    title: "Pin Handout",
    enabled: () => candidate() !== null,
    run: () => {
      const path = candidate();
      if (path) pinHandout(path, { available: workWidth() });
    },
  },
  {
    id: "handout.unpin",
    title: "Unpin Handout",
    enabled: () => pinnedHandout() !== null,
    run: unpinHandout,
  },
  {
    id: "handout.toggle",
    title: "Show or hide the pinned handout",
    enabled: () => pinnedHandout() !== null,
    run: () => {
      setHandoutCollapsed(!handoutCollapsed());
    },
  },
  {
    id: "handout.wider",
    title: "Make the pinned handout wider",
    enabled: () => pinnedHandout() !== null && !handoutCollapsed(),
    run: () => setHandoutWidth(handoutWidth() + HANDOUT_STEP, workWidth()),
  },
  {
    id: "handout.narrower",
    title: "Make the pinned handout narrower",
    enabled: () => pinnedHandout() !== null && !handoutCollapsed(),
    run: () => setHandoutWidth(handoutWidth() - HANDOUT_STEP, workWidth()),
  },
];

export function registerHandoutCommands(): () => void {
  return registerCommands(commands);
}
