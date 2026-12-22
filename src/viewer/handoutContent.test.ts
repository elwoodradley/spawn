// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import type mammoth from "mammoth";
import JSZip from "jszip";
import { expect, it, vi } from "vitest";
import { docxToHtml } from "./docx";
import { markMatches, clearMarks } from "./find";

// Node Mammoth takes a Buffer. Keep the browser's conversion and sanitizing steps.
vi.mock("mammoth", async (original) => {
  const { default: m } = await original<{ default: typeof mammoth }>();
  return {
    default: {
      convertToHtml: (
        { arrayBuffer }: { arrayBuffer: ArrayBuffer },
        options: Parameters<typeof m.convertToHtml>[1],
      ) => m.convertToHtml({ buffer: Buffer.from(arrayBuffer) }, options),
    },
  };
});

async function convert(content: string) {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body><w:p>${content}</w:p></w:body></w:document>`,
  );
  const bytes = await zip.generateAsync({ type: "arraybuffer" });
  const before = bytes.slice(0);
  const result = await docxToHtml(bytes);
  expect(bytes).toEqual(before);
  return result;
}

it("keeps the instructor's highlight through Find and Clear", async () => {
  const { html } = await convert(
    '<w:r><w:rPr><w:highlight w:val="yellow"/><w:color w:val="000000"/></w:rPr><w:t>answer.py</w:t></w:r><w:r><w:t> or starter.py</w:t></w:r>',
  );
  const root = document.createElement("article");
  root.innerHTML = html;
  expect(markMatches(root, "answer")).toHaveLength(1);
  clearMarks(root);
  expect(root.querySelector(".sp-docx-highlight")?.textContent).toBe("answer.py");
  expect(root.textContent).toBe("answer.py or starter.py");
});
const run = (s: string) => `<m:r><m:t>${s}</m:t></m:r>`;
it("keeps inline math in place with comparisons escaped", async () => {
  const { html, warnings } = await convert(
    `<w:r><w:t>Compute </w:t></w:r><m:oMath>${run("x+42 &lt; y")}</m:oMath>`,
  );
  expect(html).toContain("Compute x+42 &lt; y");
  expect(warnings).toEqual([]);
});
it("keeps grouped fractions and powers in a display equation", async () => {
  const { html } = await convert(
    `<m:oMathPara><m:oMath><m:f><m:num>${run("a+b")}</m:num><m:den><m:sSup><m:e>${run("x")}</m:e><m:sup>${run("2")}</m:sup></m:sSup></m:den></m:f></m:oMath></m:oMathPara>`,
  );
  expect(html).toContain("((a+b)/((x)^(2)))");
});
it("marks unsupported math in place rather than dropping the operator", async () => {
  const { html, warnings } = await convert(
    `<m:oMath><m:nary><m:e>${run("x")}</m:e></m:nary></m:oMath>`,
  );
  expect(html).toContain("See equation in original Word document");
  expect(warnings[0]).toContain("equations");
});

it("passes an ordinary handout through unchanged", async () => {
  const { html, warnings } = await convert("<w:r><w:t>Grading</w:t></w:r>");
  expect(html).toBe("<p>Grading</p>");
  expect(warnings).toEqual([]);
});

it("shows square roots and subscripts without losing grouping", async () => {
  const { html } = await convert(
    `<m:oMath><m:rad><m:deg/><m:e><m:sSub><m:e>${run("x")}</m:e><m:sub>${run("i")}</m:sub></m:sSub></m:e></m:rad></m:oMath>`,
  );
  expect(html).toContain("√((x)_(i))");
});

it("does not turn a no-bar stack into division", async () => {
  const { html } = await convert(
    `<m:oMath><m:f><m:fPr><m:type m:val="noBar"/></m:fPr><m:num>${run("n")}</m:num><m:den>${run("k")}</m:den></m:f></m:oMath>`,
  );
  expect(html).toContain("See equation in original Word document");
});

it.each([
  '<m:sty m:val="b"/>',
  '<m:sty m:val="bi"/>',
  '<m:scr m:val="double-struck"/>',
  "<w:b/>",
  "<w:strike/>",
  "<w:dstrike/>",
])("flags meaning-bearing math formatting %s", async (prop) => {
  const prefix = prop.slice(1, 2);
  const { html, warnings } = await convert(
    `<m:oMath>${run("x")}<m:r><${prefix}:rPr>${prop}</${prefix}:rPr><m:t>+5</m:t></m:r></m:oMath>`,
  );
  expect(html).toContain("See equation in original");
  expect(warnings.length).toBeGreaterThan(0);
});
it("allows ordinary math italic and disabled strike", async () => {
  const { html } = await convert(
    '<m:oMath><m:r><m:rPr><m:sty m:val="i"/></m:rPr><w:rPr><w:strike w:val="off"/></w:rPr><m:t>x</m:t></m:r></m:oMath>',
  );
  expect(html).toBe("<p>x</p>");
});
it("separates display lines and skips empty equations", async () => {
  const { html, warnings } = await convert(
    `<m:oMathPara><m:oMath>${run("a=b")}</m:oMath><m:oMath/><m:oMath>${run("c=d")}</m:oMath></m:oMathPara>`,
  );
  expect(html).toMatch(/a=b<br\s*\/?>c=d/);
  expect(warnings).toEqual([]);
});
it("keeps tracked insertions inline and deletions hidden", async () => {
  const { html } = await convert(
    `<w:r><w:t>Tracked </w:t></w:r><w:ins><m:oMath>${run("x+42")}</m:oMath></w:ins><w:del><m:oMath>${run("old")}</m:oMath></w:del><w:r><w:t> after.</w:t></w:r>`,
  );
  expect(html).toBe("<p>Tracked x+42 after.</p>");
});
it("identifies adjacent highlight colours without changing the copied text", async () => {
  const highlight = (color: string, t: string) =>
    `<w:r><w:rPr><w:highlight w:val="${color}"/></w:rPr><w:t>${t}</w:t></w:r>`;
  const { html, multipleHighlights } = await convert(
    highlight("green", "use a loop") + highlight("red", "use import"),
  );
  const root = document.createElement("article");
  root.innerHTML = html;
  expect(
    [...root.querySelectorAll(".sp-docx-highlight")].map((h) => h.getAttribute("data-highlight")),
  ).toEqual(["green", "red"]);
  expect(root.textContent).toBe("use a loopuse import");
  expect(multipleHighlights).toBe(true);
  expect(root.querySelectorAll(".sp-hl-labelled")).toHaveLength(2);
});

it("outlines noncurrent search results on highlighted text", () => {
  const css = readFileSync("src/viewer/DocxView.css", "utf8");
  const style = document.createElement("style");
  style.textContent = css;
  const root = document.createElement("article");
  root.className = "sp-docx__body";
  root.innerHTML = '<span class="sp-docx-highlight">answer.py answer.txt</span>';
  document.head.append(style);
  document.body.append(root);
  try {
    const matches = markMatches(root, "answer");
    expect(getComputedStyle(matches[1]!).outline).toContain("dotted");
  } finally {
    root.remove();
    style.remove();
  }
});

it("keeps a highlighted filename searchable inside a hyperlink", async () => {
  const { html } = await convert(
    '<w:hyperlink w:anchor="files"><w:r><w:rPr><w:highlight w:val="green"/></w:rPr><w:t>answer.py</w:t></w:r></w:hyperlink>',
  );
  const root = document.createElement("article");
  root.innerHTML = html;
  expect(root.querySelector("a .sp-docx-highlight")?.textContent).toBe("answer.py");
  expect(markMatches(root, "answer")).toHaveLength(1);
});

it("keeps a highlight on text in a code paragraph", async () => {
  const { html } = await convert(
    '<w:pPr><w:pStyle w:val="Code"/></w:pPr><w:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><w:t>print(x)</w:t></w:r>',
  );
  expect(html).toContain("sp-docx-highlight");
  expect(html).toContain("print(x)");
});

const highlighted = (t: string, color = "green", bold = false) =>
  `<w:r><w:rPr><w:highlight w:val="${color}"/>${bold ? "<w:b/>" : ""}</w:rPr><w:t>${t}</w:t></w:r>`;
it("labels a phrase once across bold, resetting after plain text and paragraph breaks", async () => {
  const { html } = await convert(
    highlighted("use a ") +
      highlighted("while", "green", true) +
      highlighted(" loop") +
      "<w:r><w:t> or </w:t></w:r>" +
      highlighted("more") +
      "</w:p><w:p>" +
      highlighted("again") +
      highlighted("end", "red"),
  );
  const root = document.createElement("article");
  root.innerHTML = html;
  expect([...root.querySelectorAll(".sp-hl-labelled")].map((e) => e.textContent)).toEqual([
    "use a ",
    "more",
    "again",
    "end",
  ]);
});
it("places colour labels after code instead of before indentation", () => {
  const css = readFileSync("src/viewer/DocxView.css", "utf8");
  expect(css).toMatch(/pre .*sp-hl-labelled::before[^{]*\{\s*content: none;/);
  expect(css).toMatch(/pre .*sp-hl-labelled::after/);
});
const mathHighlight = (t: string) =>
  `<m:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><m:t>${t}</m:t></m:r>`;
it("preserves a uniform math highlight on its own display line only", async () => {
  const { html } = await convert(
    `<m:oMathPara><m:oMath>${mathHighlight("x=")}${mathHighlight("1")}</m:oMath><m:oMath>${run("x=2")}</m:oMath></m:oMathPara>`,
  );
  const root = document.createElement("article");
  root.innerHTML = html;
  expect(root.querySelector('[data-highlight="yellow"]')?.textContent).toBe("x=1");
  expect(root.querySelectorAll("br")).toHaveLength(1);
});
it("flags partially highlighted math", async () => {
  const { html, warnings } = await convert(`<m:oMath>${run("x=")}${mathHighlight("1")}</m:oMath>`);
  expect(html).toContain("See equation in original");
  expect(warnings.length).toBeGreaterThan(0);
});
