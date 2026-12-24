import { describe, expect, it, vi } from "vitest";

import type { Candidate } from "../ipc";

/** Discovery answers held back until the test lets each one go. */
const waiting = new Map<string, (found: Candidate[]) => void>();
let picked: string | null = null;
let folder: string | null = null;
/** When a test fills this, only these paths exist. */
const present = new Map<string, "file" | "folder">();
const invalid = new Set<string>();
const probe = vi.fn((path: string) =>
  invalid.has(path)
    ? Promise.reject(new Error("not a Python interpreter"))
    : Promise.resolve({ executable: path, version: "3.12", prefix: "/env", platform: "test" }),
);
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
  probeInterpreter: probe,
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

  it("ignores unavailable Store aliases even when saved or returned by discovery", async () => {
    const alias = "C:/Users/student/AppData/Local/Microsoft/WindowsApps/python3.exe";
    saved.set("interpreter:/p", alias);
    invalid.add(alias);
    probe.mockClear();
    const run = refreshInterpreters("/p");
    await tick();
    waiting.get("/p")?.([{ path: alias, source: "path" }, venv]);
    await run;
    expect(candidates()).toEqual([venv]);
    expect(selectedInterpreter()).toBe(venv.path);
    expect(probe).toHaveBeenCalledWith(alias);
    invalid.delete(alias);
  });

  it.each(["python.exe", "python3.exe"])("keeps a working saved WindowsApps %s", async (name) => {
    const path = "C:/Users/student/AppData/Local/Microsoft/WindowsApps/" + name;
    saved.set("interpreter:/p", path);
    const run = refreshInterpreters("/p");
    await tick();
    waiting.get("/p")?.([venv]);
    await run;
    expect(selectedInterpreter()).toBe(path);
    expect(candidates()).toContainEqual({ path, source: "custom" });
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
      invalid.clear();
    }
  };

  it("keeps the previous choice when a browsed shortcut fails its probe", async () => {
    picked = "C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe";
    invalid.add(picked);
    probe.mockClear();
    const before = selectedInterpreter();
    await browseOn("Win32");
    expect(probe).toHaveBeenCalledOnce();
    expect(selectedInterpreter()).toBe(before);
    expect(croakToast).toHaveBeenCalledWith(expect.stringContaining("unchanged"));
  });

  it.each([
    ["Linux x86_64", "/p/other-venv/bin/python"],
    ["Win32", "C:/env/Scripts/python.exe"],
    ["Win32", "C:/Users/student/AppData/Local/Microsoft/WindowsApps/python.exe"],
    [
      "Win32",
      "C:/Users/student/AppData/Local/Microsoft/WindowsApps/PythonSoftwareFoundation.PythonManager_3847v3x7pw1km/python.exe",
    ],
  ])("saves the exact file on %s", async (platform, path) => {
    picked = path;
    await browseOn(platform);
    expect(saved.get("interpreter:/p")).toBe(path);
    expect(selectedInterpreter()).toBe(path);
  });

  it.each([
    ["an environment", "/envs/ml", "/envs/ml/bin/python"],
    ["an environment with only python3", "/envs/ml", "/envs/ml/bin/python3"],
    ["its bin folder", "/envs/ml/bin", "/envs/ml/bin/python"],
    ["a project with a hidden .venv", "/work/other", "/work/other/.venv/bin/python"],
  ])("on a Mac, takes the Python inside %s", async (_what, chosen, python) => {
    folder = chosen;
    present.set(python, "file");
    if (chosen === "/envs/ml") present.set("/envs/ml/pyvenv.cfg", "file");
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

  it.each(["python", "bin/python", "bin/python3"])(
    "prefers the hidden project environment over %s",
    async (name) => {
      folder = "/course";
      for (const path of [name, ".venv/bin/python", "venv/bin/python"])
        present.set("/course/" + path, "file");
      probe.mockClear();
      await browseOn("MacIntel");
      expect(probe).toHaveBeenCalledTimes(1);
      expect(probe).toHaveBeenCalledWith("/course/.venv/bin/python");
      expect(selectedInterpreter()).toBe("/course/.venv/bin/python");
    },
  );

  it("does not run an unrelated file just because its name is python", async () => {
    folder = "/notes";
    present.set("/notes/python", "file");
    present.set("/notes/bin/python", "file");
    probe.mockClear();
    await browseOn("MacIntel");
    expect(probe).not.toHaveBeenCalled();
  });

  it.each(["pyvenv.cfg", "conda-meta"])(
    "explicit environment with %s wins over nested one",
    async (marker) => {
      folder = "/ml";
      present.set("/ml/" + marker, marker === "conda-meta" ? "folder" : "file");
      present.set("/ml/bin/python", "file");
      present.set("/ml/.venv/bin/python", "file");
      await browseOn("MacIntel");
      expect(selectedInterpreter()).toBe("/ml/bin/python");
    },
  );

  it("keeps the working selection and setting if the new Python cannot start", async () => {
    const before = selectedInterpreter();
    const setting = saved.get("interpreter:/p");
    folder = "/bad";
    const path = "/bad/.venv/bin/python";
    present.set(path, "file");
    invalid.add(path);
    croakToast.mockClear();
    await browseOn("MacIntel");
    expect(selectedInterpreter()).toBe(before);
    expect(saved.get("interpreter:/p")).toBe(setting);
    expect(candidates().some((c) => c.path === path)).toBe(false);
    expect(croakToast).toHaveBeenCalled();
  });
});
