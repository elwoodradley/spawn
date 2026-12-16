import { describe, expect, it } from "vitest";

import { EMPTY_CLUTCH, normalizeClutch } from "./clutch";

describe("normalizeClutch", () => {
  it("returns defaults for nothing or garbage", () => {
    expect(normalizeClutch(null)).toEqual(EMPTY_CLUTCH);
    expect(normalizeClutch("toad")).toEqual(EMPTY_CLUTCH);
  });

  it("keeps valid fields and drops bad ones", () => {
    const clutch = normalizeClutch({
      brood: "/b",
      tabs: ["/b/a.py", 42, "/b/b.py"],
      active: "",
      sidebarWidth: "wide",
      outputHeight: 300,
      sidebarVisible: false,
      outputVisible: "yes",
      sidebarTab: "pool",
    });
    expect(clutch).toEqual({
      brood: "/b",
      tabs: ["/b/a.py", "/b/b.py"],
      active: null,
      sidebarWidth: 260,
      outputHeight: 300,
      outputShare: 0.5,
      outputPlacement: "right",
      sidebarVisible: false,
      outputVisible: true,
      sidebarTab: "pool",
      // Saved sessions from before the pinned handout have none.
      handout: null,
      handoutWidth: 380,
      handoutCollapsed: false,
    });
  });

  it("keeps a pinned handout and its pane, and ignores a malformed one", () => {
    const kept = normalizeClutch({
      handout: "/b/a.docx",
      handoutWidth: 420,
      handoutCollapsed: true,
    });
    expect(kept.handout).toBe("/b/a.docx");
    expect(kept.handoutWidth).toBe(420);
    expect(kept.handoutCollapsed).toBe(true);
    expect(normalizeClutch({ handout: 7, handoutWidth: "wide" }).handout).toBeNull();
    expect(normalizeClutch({ handout: 7, handoutWidth: "wide" }).handoutWidth).toBe(380);
  });

  it("falls back to the brood tab for an unknown sidebar tab", () => {
    expect(normalizeClutch({ sidebarTab: "lily-pad" }).sidebarTab).toBe("brood");
  });
});
