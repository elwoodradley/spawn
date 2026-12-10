// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { registerCommand, clearCommands } from "./commands";
import { exampleFiles, FIRST_EXAMPLE } from "./examples";
import { clampShare, outputSide, SIDE_BY_SIDE_MIN } from "./layout";
import { allCommandsMenu } from "../ui/TopBar";

describe("where the results go", () => {
  it("beside the code in a wide window, under it in a narrow one", () => {
    expect(outputSide(SIDE_BY_SIDE_MIN)).toBe("right");
    expect(outputSide(1280)).toBe("right");
    // Half a 1280px screen on a tiling desktop.
    expect(outputSide(620)).toBe("bottom");
  });

  it("goes under the code when the student chose that, whatever the width", () => {
    expect(outputSide(1600, "bottom")).toBe("bottom");
    // A choice of "beside" still stacks when two columns will not fit.
    expect(outputSide(620, "right")).toBe("bottom");
  });

  it("never lets either side take the whole width", () => {
    expect(clampShare(0)).toBe(0.2);
    expect(clampShare(0.5)).toBe(0.5);
    expect(clampShare(3)).toBe(0.8);
  });
});

describe("the menu button", () => {
  it("offers the command search first, then every menu as a submenu", () => {
    registerCommand({ id: "palette.open", title: "Command palette", run: () => {} });
    const entries = allCommandsMenu([
      { label: "File", items: [] },
      { label: "Run", items: [] },
    ]);
    clearCommands();
    expect(entries[0]).toMatchObject({ kind: "command", id: "palette.open" });
    expect(entries.slice(2)).toEqual([
      { kind: "submenu", label: "File", items: [] },
      { kind: "submenu", label: "Run", items: [] },
    ]);
  });
});

describe("the bundled examples", () => {
  it("include the first program and only text files", () => {
    const files = exampleFiles();
    expect(files.map((f) => f.name)).toContain(FIRST_EXAMPLE);
    expect(files.every((f) => /\.(py|md)$/.test(f.name) && f.text.length > 0)).toBe(true);
  });
});
