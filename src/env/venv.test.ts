import { describe, expect, it, vi } from "vitest";

vi.mock("../app/state", () => ({ brood: () => null }));
vi.mock("../ipc", () => ({}));
vi.mock("../spawn/controller", () => ({ output: {} }));
vi.mock("./store", () => ({}));

const { venvCommand } = await import("./venv");

describe("how a project environment is created", () => {
  it("uses uv when it is installed", () => {
    expect(venvCommand("/bin/uv", "/usr/bin/python3", false)).toEqual({
      program: "/bin/uv",
      args: ["venv"],
      display: "uv venv",
    });
    expect(venvCommand("/bin/uv", null, true)?.args).toEqual(["sync"]);
  });

  it("falls back to Python's own venv when uv is missing", () => {
    expect(venvCommand(null, "/usr/bin/python3", false)).toEqual({
      program: "/usr/bin/python3",
      args: ["-m", "venv", ".venv"],
      display: "python -m venv .venv",
    });
  });

  it("has no way to sync, or to start at all, without uv or a Python", () => {
    expect(venvCommand(null, "/usr/bin/python3", true)).toBeNull();
    expect(venvCommand(null, null, false)).toBeNull();
  });
});
