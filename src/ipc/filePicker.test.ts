import { expect, it, vi } from "vitest";
import { open } from "@tauri-apps/plugin-dialog";
import { pickFile } from "./dialog";
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn(() => Promise.resolve(null)) }));
it.each([
  ["MacIntel", "document", false],
  ["Win32", "interpreter", false],
  ["Linux", "document", true],
  ["Win32", "document", true],
] as const)("picker on %s for %s", async (platform, kind, filtered) => {
  vi.stubGlobal("navigator", { platform });
  try {
    expect(await pickFile(undefined, kind)).toBeNull();
    expect(Boolean(vi.mocked(open).mock.calls.at(-1)?.[0]?.filters?.length)).toBe(filtered);
  } finally {
    vi.unstubAllGlobals();
  }
});
