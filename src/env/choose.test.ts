import { describe, expect, it } from "vitest";

import { chooseInterpreter, fallbackInterpreter, isAbsolutePath, usableSaved } from "./choose";

const sys = { path: "/usr/bin/python3", source: "system" as const, version: "3.9.6" };
const brew = { path: "/opt/homebrew/bin/python3.13", source: "homebrew" as const, version: "3.13" };
const venv = { path: "/p/.venv/bin/python", source: "broodVenv" as const };

describe("chooseInterpreter", () => {
  it("honours a saved choice, even the system Python, but still warns", () => {
    expect(chooseInterpreter([venv, sys], "/usr/bin/python3")).toMatchObject({
      path: "/usr/bin/python3",
    });
    expect(chooseInterpreter([venv, sys], "/usr/bin/python3").warning).toMatch(/system Python/);
    expect(chooseInterpreter([venv, sys], venv.path)).toEqual({ path: venv.path, warning: null });
  });

  it("skips the system Python when anything else exists", () => {
    expect(chooseInterpreter([sys, brew], null)).toEqual({ path: brew.path, warning: null });
  });

  it("uses the system Python only as a last resort, with a warning naming it", () => {
    const c = chooseInterpreter([sys], null);
    expect(c.path).toBe("/usr/bin/python3");
    expect(c.warning).toContain("/usr/bin/python3 (3.9.6)");
  });

  it("returns nothing when nothing was found", () => {
    expect(chooseInterpreter([], null)).toEqual({ path: null, warning: null });
  });
});

describe("a saved choice", () => {
  it("is kept when it is a full path", () => {
    expect(usableSaved("/home/me/.local/bin/python3.14")).toBe("/home/me/.local/bin/python3.14");
    expect(usableSaved("C:\\Python312\\python.exe")).toBe("C:\\Python312\\python.exe");
  });

  it("is forgotten when the home folder is missing from it", () => {
    // What builds before 0.1.1 could save when uv was run from the home folder.
    expect(usableSaved(".local/bin/python3.14")).toBeNull();
    expect(usableSaved("python3")).toBeNull();
    expect(usableSaved(null)).toBeNull();
  });

  it("knows a full path on each system", () => {
    expect(isAbsolutePath("/usr/bin/python3")).toBe(true);
    expect(isAbsolutePath("D:/envs/python.exe")).toBe(true);
    expect(isAbsolutePath("\\\\server\\share\\python.exe")).toBe(true);
    expect(isAbsolutePath("./.venv/bin/python")).toBe(false);
  });
});

describe("when the selected Python is missing", () => {
  it("uses the project's own environment first", () => {
    expect(fallbackInterpreter("/gone/python", [brew, venv, sys], ["/usr/bin/python3"])).toBe(
      "/p/.venv/bin/python",
    );
  });

  it("then python3 on PATH, then python", () => {
    expect(fallbackInterpreter("/gone/python", [brew, sys], ["/usr/bin/python3", null])).toBe(
      "/usr/bin/python3",
    );
    expect(fallbackInterpreter("/gone/python", [], [null, "/usr/bin/python"])).toBe(
      "/usr/bin/python",
    );
  });

  it("never falls back to the path that is missing, and gives up with nothing left", () => {
    expect(fallbackInterpreter("/p/.venv/bin/python", [venv], ["/p/.venv/bin/python"])).toBeNull();
    expect(fallbackInterpreter("/gone/python", [], [null, null])).toBeNull();
  });
});
