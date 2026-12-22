import { describe, expect, it, vi } from "vitest";

import type { Candidate } from "../ipc";

/** Discovery answers held back until the test lets each one go. */
const waiting = new Map<string, (found: Candidate[]) => void>();
let picked: string | null = null;
let folder: string | null = null;
/** When a test fills this, only these paths exist. */
const present = new Map<string, "file" | "folder">();
const croakToast = vi.fn<(text: string) => void>();
const saved = new Map<string, string>();
const missing = new Set<string>();

vi.mock("../app/state", () => ({ brood: () => "/p" }));
vi.mock("../app/toast", () => ({ croakToast }));
vi.mock("../ipc", () => ({
  baseName: (path: string) => path.split("/").at(-1) ?? path,
  joinPath: (...parts: string[]) => parts.join("/"),
  isDirectory: (path: string) => Promise.resolve(present.get(path) === "folder"),
  pickFolder: () => Promise.resolve(folder),
  discoverInterpreters: (root: string | null) =>
    new Promise<Candidate[]>((resolve) => waiting.set(root ?? "", resolve)),
  uvPath: () => Promise.resolve(null),
  getSetting: (key: string, fallback: unknown) => Promise.resolve(saved.get(key) ?? fallback),
  setSetting: (key: string, value: string) => {
    saved.set(key, value);
    return Promise.resolve();
  },
  pathExists: (path: string) =>
    Promise.resolve(present.size > 0 ? present.has(path) : !missing.has(path)),
  pickFile: () => Promise.resolve(picked),
  probeInterpreter: () => Promise.reject(new Error("not in this test")),
  probeMl: () => Promise.reject(new Error("not in this test")),
  sysMemory: () => Promise.resolve({ used: 0, total: 0 }),
  which: (name: string) => Promise.resolve(name === "python3" ? "/usr/bin/python3" : null),
}));

const {
  browseInterpreter,
  candidates,
  refreshInterpreters,
  runnableInterpreter,
  selectedInterpreter,
} = await import("./store");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const uvManaged: Candidate = { path: "/home/me/.local/bin/python3.14", source: "uvManaged" };
const venv: Candidate = { path: "/p/.venv/bin/python", source: "broodVenv" };
const system: Candidate = { path: "/usr/bin/python3", source: "system" };

describe("refreshing the list of Pythons", () => {
  it("lets the project's answer win when the no-project answer arrives late", async () => {
    // Start-up: once with no project, then for the restored project.
    const first = refreshInterpreters(null);
    const second = refreshInterpreters("/p");
    await tick();
    waiting.get("/p")?.([venv, uvManaged, system]);
    await tick();
    expect(selectedInterpreter()).toBe("/p/.venv/bin/python");
    // The no-project answer lands last. It knows no .venv; it must not apply.
    waiting.get("")?.([uvManaged, system]);
    await Promise.all([first, second]);
    expect(selectedInterpreter()).toBe("/p/.venv/bin/python");
    expect(candidates().some((c) => c.source === "broodVenv")).toBe(true);
  });

  it("keeps the choice saved for the project", async () => {
    saved.set("interpreter:/p", "/usr/bin/python3");
    const run = refreshInterpreters("/p");
    await tick();
    waiting.get("/p")?.([venv, uvManaged, system]);
    await run;
    expect(selectedInterpreter()).toBe("/usr/bin/python3");
  });

  it("forgets a saved path with the home folder missing and prefers the .venv", async () => {
    saved.set("interpreter:/p", ".local/bin/python3.14");
    const run = refreshInterpreters("/p");
    await tick();
    waiting.get("/p")?.([venv, uvManaged, system]);
    await run;
    expect(selectedInterpreter()).toBe("/p/.venv/bin/python");
  });
});

describe("the Python a run starts with", () => {
  it("is the selected one when it exists", async () => {
    expect(await runnableInterpreter()).toEqual({ path: "/p/.venv/bin/python", note: null });
  });

  it("falls back to python3 on PATH when the selected one is gone, and says so", async () => {
    saved.delete("interpreter:/p");
    const run = refreshInterpreters("/p");
    await tick();
    waiting.get("/p")?.([uvManaged]);
    await run;
    missing.add(uvManaged.path);
    const result = await runnableInterpreter();
    expect(result.path).toBe("/usr/bin/python3");
    expect(result.note).toContain("could not be found");
    expect(result.note).toContain("/usr/bin/python3");
  });
});

describe("browsing for a Python", () => {
  const browseOn = async (platform: string) => {
    vi.stubGlobal("navigator", { platform });
    try {
      await browseInterpreter();
    } finally {
      vi.unstubAllGlobals();
      picked = null;
      folder = null;
      present.clear();
    }
  };

  it("saves the exact file chosen on Linux and Windows", async () => {
    picked = "/p/other-venv/bin/python";
    await browseOn("Linux x86_64");
    expect(saved.get("interpreter:/p")).toBe("/p/other-venv/bin/python");
    expect(selectedInterpreter()).toBe("/p/other-venv/bin/python");
  });

  it.each([
    ["an environment", "/envs/ml", "/envs/ml/bin/python"],
    ["an environment with only python3", "/envs/ml", "/envs/ml/bin/python3"],
    ["its bin folder", "/envs/ml/bin", "/envs/ml/bin/python"],
    ["a project with a hidden .venv", "/work/other", "/work/other/.venv/bin/python"],
  ])("on a Mac, takes the Python inside %s", async (_what, chosen, python) => {
    folder = chosen;
    present.set(python, "file");
    // What the Mac's file picker would have handed over instead.
    picked = "/Library/Frameworks/Python3.framework/Versions/3.9/bin/python3.9";
    await browseOn("MacIntel");
    expect(saved.get("interpreter:/p")).toBe(python);
    expect(selectedInterpreter()).toBe(python);
  });

  it("on a Mac, keeps the current Python and says so when the folder has none", async () => {
    const before = selectedInterpreter();
    folder = "/work/notes";
    present.set("/work/notes/python", "folder");
    await browseOn("MacIntel");
    expect(selectedInterpreter()).toBe(before);
    expect(croakToast).toHaveBeenCalledWith(expect.stringContaining("no Python in notes"));
  });

  it("on a Mac, changes nothing when the picker is cancelled", async () => {
    const before = selectedInterpreter();
    croakToast.mockClear();
    await browseOn("MacIntel");
    expect(selectedInterpreter()).toBe(before);
    expect(croakToast).not.toHaveBeenCalled();
  });
});
