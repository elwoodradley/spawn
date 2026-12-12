import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-dialog", () => ({}));

const { saveChoice } = await import("./dialog");

describe("the answer to an unsaved-changes prompt", () => {
  const labels = { save: "Save", discard: "Close without saving" };

  it("reads the button's own text", () => {
    expect(saveChoice("Save", labels)).toBe("save");
    expect(saveChoice("Close without saving", labels)).toBe("discard");
    expect(saveChoice("Keep open", labels)).toBe("cancel");
  });

  it("reads the generic words some systems answer with", () => {
    expect(saveChoice("Yes", labels)).toBe("save");
    expect(saveChoice("No", labels)).toBe("discard");
    expect(saveChoice("Cancel", labels)).toBe("cancel");
  });

  it("treats anything unexpected as going back, never as throwing work away", () => {
    expect(saveChoice("", labels)).toBe("cancel");
    expect(saveChoice("Ok", labels)).toBe("cancel");
  });
});
