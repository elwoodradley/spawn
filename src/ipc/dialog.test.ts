import { describe, expect, it, vi } from "vitest";
import { save } from "@tauri-apps/plugin-dialog";

vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn() }));

const { saveChoice, pickOutputPath, pickSavePath } = await import("./dialog");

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

it("uses a text filter for transcripts and preserves the Python save dialog", async () => {
  vi.mocked(save).mockResolvedValueOnce("C:\\lab.v1\\answer");
  expect(await pickOutputPath("sample-output.txt")).toEqual({
    path: "C:\\lab.v1\\answer.txt",
    normalized: true,
  });
  expect(save).toHaveBeenCalledWith({
    defaultPath: "sample-output.txt",
    filters: [
      { name: "Plain text", extensions: ["txt"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  await pickSavePath("script.py");
  expect(save).toHaveBeenLastCalledWith({
    defaultPath: "script.py",
    filters: [{ name: "Python", extensions: ["py"] }],
  });
});

it.each([null, "/tmp/log.txt", "/tmp/results.log", "data.csv"])(
  "preserves cancellation or explicit extension %s",
  async (path) => {
    vi.mocked(save).mockResolvedValueOnce(path);
    expect(await pickOutputPath("log.txt")).toEqual(path ? { path, normalized: false } : null);
  },
);
