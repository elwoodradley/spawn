import { describe, expect, it } from "vitest";

import { HEIGHT_MESSAGE, reportedHeight, withNonce } from "./HtmlBlock";

describe("reportedHeight", () => {
  it("reads the frame's height message", () => {
    expect(reportedHeight({ type: HEIGHT_MESSAGE, height: 120.4 })).toBe(121);
  });

  it("ignores other messages and bad values", () => {
    expect(reportedHeight({ type: "other", height: 10 })).toBeNull();
    expect(reportedHeight({ type: HEIGHT_MESSAGE, height: "10" })).toBeNull();
    expect(reportedHeight({ type: HEIGHT_MESSAGE, height: -1 })).toBeNull();
    expect(reportedHeight(null)).toBeNull();
  });

  it("caps a runaway height", () => {
    expect(reportedHeight({ type: HEIGHT_MESSAGE, height: 1e9 })).toBe(2000);
  });
});

describe("withNonce", () => {
  it("gives every script the page nonce, inline or loaded", () => {
    const html = '<p>x</p><script>go()</script><SCRIPT src="a.js" defer></SCRIPT>';
    expect(withNonce(html, "n1")).toBe(
      '<p>x</p><script nonce="n1">go()</script><script nonce="n1" src="a.js" defer></SCRIPT>',
    );
  });

  it("replaces a nonce the content came with", () => {
    expect(withNonce('<script nonce="theirs" type="module">', "ours")).toBe(
      '<script nonce="ours" type="module">',
    );
  });

  it("leaves the markup alone when the page has no policy", () => {
    expect(withNonce("<script>go()</script>", "")).toBe("<script>go()</script>");
  });
});
