import { describe, expect, it, vi } from "vitest";

import type { Candidate } from "../ipc";

/** Discovery answers held back until the test lets each one go. */
const waiting = new Map<string, (found: Candidate[]) => void>();
let picked: string | null = null;
const saved = new Map<string, string>();
const missing = new Set<string>();

vi.mock("../app/state", () => ({ brood: () => "/p" }));
vi.mock("../ipc", () => ({
  discoverInterpreters: (root: string | null) =>
    new Promise<Candidate[]>((resolve) => waiting.set(root ?? "", resolve)),
  uvPath: () => Promise.resolve(null),
  getSetting: (key: string, fallback: unknown) => Promise.resolve(saved.get(key) ?? fallback),
  setSetting: (key: string, value: string) => {
    saved.set(key, value);
    return Promise.resolve();
  },
  pathExists: (path: string) => Promise.resolve(!missing.has(path)),
  pickFile: () => Promise.resolve(picked),
  probeInterpreter: () => Promise.reject(new Error("not in this test")),
  probeMl: () => Promise.reject(new Error("not in this test")),
  sysMemory: () => Promise.resolve({ used: 0, total: 0 }),
  which: (name: string) => Promise.resolve(name === "python3" ? "/usr/bin/python3" : null),
}));

const { candidates, refreshInterpreters, runnableInterpreter, selectedInterpreter } =
  await import("./store");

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

it("saves the precise interpreter path supplied by the picker", async () => {
  const { browseInterpreter } = await import("./store");
  picked = "/p/other-venv/bin/python";
  try {
    await browseInterpreter();
    expect(saved.get("interpreter:/p")).toBe(picked);
    expect(selectedInterpreter()).toBe(picked);
  } finally {
    picked = null;
  }
});
