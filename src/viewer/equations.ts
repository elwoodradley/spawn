import JSZip from "jszip";

const MATH = "http://schemas.openxmlformats.org/officeDocument/2006/math";
const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MISSING = "[See equation in original Word document]";

function hasMeaningfulStyle(run: Element): boolean {
  for (const properties of run.children) {
    if (properties.localName !== "rPr") continue;
    for (const prop of properties.children) {
      const value = prop.getAttributeNS(prop.namespaceURI, "val");
      if (prop.namespaceURI === MATH) {
        if (prop.localName === "sty" && (value === "b" || value === "bi")) return true;
        if (prop.localName === "scr" && value !== "roman") return true;
      }
      if (
        prop.namespaceURI === WORD &&
        ["b", "strike", "dstrike"].includes(prop.localName) &&
        !["false", "0", "off"].includes(value?.toLowerCase() ?? "")
      )
        return true;
    }
  }
  return false;
}

function insideParagraph(node: Element): boolean {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (parent.namespaceURI === WORD && parent.localName === "p") return true;
  }
  return false;
}

// Linearise only structures whose grouping we can preserve. Flattening an
// unfamiliar operator to its text nodes could silently change the answer.
function expression(node: Element, depth = 0): string | null {
  if (depth > 48 || node.namespaceURI !== MATH) return null;
  if (node.localName === "r" && hasMeaningfulStyle(node)) return null;
  const children = Array.from(node.children).filter(
    (c) =>
      !(c.namespaceURI === MATH && c.localName.endsWith("Pr")) &&
      !(c.namespaceURI === WORD && c.localName === "rPr"),
  );
  const pieces: string[] = [];
  for (const child of children) {
    const piece = expression(child, depth + 1);
    if (piece === null) return null;
    pieces.push(piece);
  }
  const shape = children.map((c) => c.localName).join(" ");
  switch (node.localName) {
    case "t":
      return node.textContent ?? "";
    case "oMath":
    case "r":
    case "e":
    case "num":
    case "den":
    case "sub":
    case "sup":
    case "deg":
      return pieces.join("");
    case "f":
      if (shape !== "num den" || !pieces.every(Boolean)) return null;
      // A no-bar stack can denote a binomial coefficient.
      if (node.getElementsByTagNameNS(MATH, "type")[0]?.getAttributeNS(MATH, "val") === "noBar")
        return null;
      return "((" + pieces[0] + ")/(" + pieces[1] + "))";
    case "sSup":
    case "sSub":
      if (shape !== (node.localName === "sSup" ? "e sup" : "e sub") || !pieces.every(Boolean))
        return null;
      return (
        "(" + pieces[0] + ")" + (node.localName === "sSup" ? "^" : "_") + "(" + pieces[1] + ")"
      );
    case "rad":
      if (shape === "e" && pieces[0]) return "√(" + pieces[0] + ")";
      if (shape === "deg e" && pieces[1] && !pieces[0]) return "√(" + pieces[1] + ")";
      return null;
    default:
      return null;
  }
}

// Mammoth skips Office Math. Replace it with ordinary Word text in a private
// copy before conversion, retaining the original position and XML escaping.
export async function prepareEquations(bytes: ArrayBuffer) {
  const zip = await JSZip.loadAsync(bytes);
  const path = "word/document.xml";
  const xml = await zip.file(path)?.async("string");
  if (!xml?.includes(MATH) || !xml.includes("oMath")) return { bytes, missing: false };
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Cannot read the Word document.");
  const nodes = Array.from(doc.getElementsByTagNameNS(MATH, "oMathPara"));
  nodes.push(
    ...Array.from(doc.getElementsByTagNameNS(MATH, "oMath")).filter(
      (n) => n.parentElement?.localName !== "oMathPara",
    ),
  );
  if (!nodes.length) return { bytes, missing: false };
  let missing = false;
  for (const node of nodes) {
    const lines =
      node.localName === "oMathPara"
        ? Array.from(node.children).filter((c) => c.localName !== "oMathParaPr")
        : [node];
    const run = doc.createElementNS(WORD, "w:r");
    for (const line of lines) {
      const value = expression(line)?.trim();
      if (value === "") continue;
      if (value === undefined) missing = true;
      if (run.hasChildNodes()) run.append(doc.createElementNS(WORD, "w:br"));
      const text = doc.createElementNS(WORD, "w:t");
      text.textContent = value ?? MISSING;
      run.append(text);
    }
    if (!run.hasChildNodes()) node.remove();
    else if (insideParagraph(node)) node.replaceWith(run);
    else {
      const paragraph = doc.createElementNS(WORD, "w:p");
      paragraph.append(run);
      node.replaceWith(paragraph);
    }
  }
  zip.file(path, new XMLSerializer().serializeToString(doc));
  return {
    bytes: await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" }),
    missing,
  };
}
