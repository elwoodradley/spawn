// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { sanitize } from "./docx";

const PIXEL = "data:image/png;base64,iVBORw0KGgo=";

describe("handout sanitizing", () => {
  it("keeps images embedded in the file", () => {
    expect(sanitize(`<p><img src="${PIXEL}" alt="chart"></p>`)).toContain(PIXEL);
  });

  it("drops images that would be fetched from the internet", () => {
    const html = sanitize(
      '<p>hi<img src="https://example.com/track.png"><img src="//example.com/x.png" srcset="https://example.com/2x.png 2x"></p>',
    );
    expect(html).not.toContain("example.com");
    expect(html).toContain("hi");
  });

  it("keeps links to the web, which load only when clicked", () => {
    expect(sanitize('<a href="https://docs.python.org/3/">docs</a>')).toContain(
      'href="https://docs.python.org/3/"',
    );
  });

  it("removes scripts, handlers and inline styles", () => {
    const html = sanitize('<p style="color:red" onclick="x()">a</p><script>x()</script>');
    expect(html).toBe("<p>a</p>");
  });

  it("does not leave its image rule behind for other sanitizers", async () => {
    sanitize("<p>a</p>");
    const { default: DOMPurify } = await import("dompurify");
    expect(DOMPurify.sanitize('<img src="https://example.com/a.png">')).toContain("example.com");
  });
});
