// @vitest-environment jsdom
import { render } from "solid-js/web";
import { expect, it } from "vitest";
import { viewCommands } from "../app/viewCommands";
import SettingsDialog, { closeSettings } from "./SettingsDialog";

it("opens and focuses Code help without changing the default settings page", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const dispose = render(() => <SettingsDialog />, host);
  try {
    await viewCommands.find((c) => c.id === "settings.codeHelp")?.run();
    expect(document.activeElement?.textContent).toBe("Code help");
    expect(host.querySelector(".is-active")?.textContent).toBe("Editor");
    closeSettings();
    await viewCommands.find((c) => c.id === "settings.open")?.run();
    expect(host.querySelector(".is-active")?.textContent).toBe("Appearance");
  } finally {
    closeSettings();
    dispose();
    host.remove();
  }
});
