import { describe, expect, it } from "vitest";

import { characterForRun, characterForTone } from "./Character";

describe("the character's face", () => {
  it("follows how a run ended", () => {
    expect(characterForTone("ok")).toBe("ok");
    expect(characterForTone("error")).toBe("error");
    // Stopping a program is the student's own choice, not a failure.
    expect(characterForTone("warn")).toBe("idle");
  });

  it("shows running first, then the last outcome", () => {
    expect(characterForRun(true, "ok")).toBe("running");
    expect(characterForRun(false, "none")).toBe("idle");
    expect(characterForRun(false, "ok")).toBe("ok");
    expect(characterForRun(false, "croak")).toBe("error");
    expect(characterForRun(false, "stopped")).toBe("idle");
  });
});
