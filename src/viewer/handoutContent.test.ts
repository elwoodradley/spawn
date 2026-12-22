// @vitest-environment jsdom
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
