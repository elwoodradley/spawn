import { describe, expect, it } from "vitest";

import { isCatchAllFolder } from "./catchAll";

describe("which folder a lone file turns into a project", () => {
  const personal = ["/home/me", "/home/me/Documents/", "/home/me/Desktop", null];

  it("not the home folder, Documents or Desktop", () => {
    expect(isCatchAllFolder("/home/me", personal)).toBe(true);
    expect(isCatchAllFolder("/home/me/Documents", personal)).toBe(true);
    expect(isCatchAllFolder("/home/me/Desktop/", personal)).toBe(true);
  });

  it("a folder made for the code, even inside Documents", () => {
    expect(isCatchAllFolder("/home/me/Documents/python", personal)).toBe(false);
    expect(isCatchAllFolder("/home/me/code", personal)).toBe(false);
  });
});
