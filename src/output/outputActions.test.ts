import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const save = vi.fn();
const ask = vi.fn();
const error = vi.fn();
let race = false;
vi.mock("@tauri-apps/plugin-dialog", () => ({ save, ask }));
vi.mock("../app/state", () => ({ setLastCroak: error }));
vi.mock("../app/toast", () => ({ toast: vi.fn() }));
vi.mock("../spawn/controller", () => ({
  outputFilename: () => "B-output.txt",
  output: { flush: vi.fn(), text: () => "42" },
}));
vi.mock("../ipc", async () => ({
  ...(await import("../ipc/dialog")),
  baseName: (path: string) => path,
  pathExists: (path: string) => Promise.resolve(existsSync(path)),
  writeText: (path: string, text: string, exclusive: boolean) => {
    if (race) writeFileSync(path, "late arrival");
    writeFileSync(path, text, { flag: exclusive ? "wx" : "w" });
    return Promise.resolve();
  },
}));
const { saveOutput } = await import("./outputActions");
let dir: string;
let stem: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "spawn-output-"));
  stem = join(dir, "résultat");
  race = false;
  vi.clearAllMocks();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it.each([false, true])(
  "asks before replacing a different normalized target, replace=%s",
  async (replace) => {
    writeFileSync(stem + ".txt", "original");
    expect(existsSync(stem)).toBe(false);
    save.mockResolvedValueOnce(stem);
    ask.mockResolvedValueOnce(replace);
    await saveOutput();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: "B-output.txt" }));
    expect(ask).toHaveBeenCalledWith(expect.stringContaining(stem + ".txt"), expect.anything());
    expect(readFileSync(stem + ".txt", "utf8")).toBe(replace ? "42\n" : "original");
  },
);

it("fails closed when a file appears after the check", async () => {
  save.mockResolvedValueOnce(stem);
  race = true;
  await saveOutput();
  expect(error).toHaveBeenCalledOnce();
  expect(readFileSync(stem + ".txt", "utf8")).toBe("late arrival");
});

it("leaves cancellation and explicit overwrite to the native picker", async () => {
  writeFileSync(stem + ".log", "original");
  save.mockResolvedValueOnce(null).mockResolvedValueOnce(stem + ".log");
  await saveOutput();
  expect(readFileSync(stem + ".log", "utf8")).toBe("original");
  await saveOutput();
  expect(readFileSync(stem + ".log", "utf8")).toBe("42\n");
  expect(ask).not.toHaveBeenCalled();
});
