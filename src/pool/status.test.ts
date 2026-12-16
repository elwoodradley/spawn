import { describe, expect, it } from "vitest";

import { poolClickCommand, poolLabel, poolTitle } from "./status";

describe("the console's status bar item", () => {
  it("says how many variables a ready console holds", () => {
    expect(poolLabel("cold", 0)).toBe("Console off");
    expect(poolLabel("starting", 0)).toBe("Console starting");
    expect(poolLabel("idle", 0)).toBe("Console ready, empty");
    expect(poolLabel("idle", 1)).toBe("Console ready, 1 variable");
    expect(poolLabel("idle", 7)).toBe("Console ready, 7 variables");
    expect(poolLabel("busy", 7)).toBe("Console busy");
    expect(poolLabel("croaked", 0)).toBe("Console stopped");
  });

  it("explains the count in its tooltip", () => {
    expect(poolTitle("idle", 0)).toContain("has no variables yet");
    expect(poolTitle("idle", 7)).toContain("holds 7 variables");
  });

  it("restarts a stopped console on click, and shows the variables otherwise", () => {
    expect(poolClickCommand("croaked")).toBe("pool.restart");
    expect(poolClickCommand("idle")).toBe("pool.toggleVariables");
  });
});
