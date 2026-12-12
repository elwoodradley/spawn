import { describe, expect, it } from "vitest";

import { FIGURE_END, FIGURE_START, FigureStream } from "./figures";

const chart = (title: string | null = null) =>
  `${FIGURE_START}${JSON.stringify({ kind: "figure", format: "png", data: "AAAA", width: 640, height: 480, title })}${FIGURE_END}`;

describe("FigureStream", () => {
  it("passes ordinary output straight through", () => {
    expect(new FigureStream().push("hello\n")).toEqual([{ text: "hello\n" }]);
  });

  it("takes a chart out of the text, in order with what was printed", () => {
    const pieces = new FigureStream().push(`before\n${chart("Squares")}after\n`);
    expect(pieces).toHaveLength(3);
    expect(pieces[0]).toEqual({ text: "before\n" });
    expect(pieces[1]).toMatchObject({ figure: { kind: "figure", title: "Squares", width: 640 } });
    expect(pieces[2]).toEqual({ text: "after\n" });
  });

  it("puts together a chart that arrives across several chunks", () => {
    const stream = new FigureStream();
    const whole = `a\n${chart()}b\n`;
    const pieces = [];
    for (let i = 0; i < whole.length; i += 7) pieces.push(...stream.push(whole.slice(i, i + 7)));
    const text = pieces.map((p) => ("text" in p ? p.text : "<chart>")).join("");
    expect(text).toBe("a\n<chart>b\n");
    expect(stream.end()).toBe("");
  });

  it("handles two charts in one chunk", () => {
    const pieces = new FigureStream().push(`${chart("one")}${chart("two")}`);
    expect(pieces.map((p) => ("figure" in p ? p.figure.title : null))).toEqual(["one", "two"]);
  });

  it("drops a damaged chart instead of printing it", () => {
    const pieces = new FigureStream().push(`x${FIGURE_START}{not json${FIGURE_END}y`);
    expect(pieces).toEqual([{ text: "x" }, { text: "y" }]);
  });

  it("gives back text that only looked like the start of a chart", () => {
    const stream = new FigureStream();
    expect(stream.push("price\x1b]77")).toEqual([{ text: "price" }]);
    expect(stream.push("70 dollars\n")).toEqual([{ text: "\x1b]7770 dollars\n" }]);
  });

  it("does not print megabytes of an unfinished chart when the run ends", () => {
    const stream = new FigureStream();
    stream.push(`done\n${FIGURE_START}{"kind":"figure","data":"AAAA`);
    expect(stream.end()).toBe("");
  });

  it("returns a held-back escape character when the run ends", () => {
    const stream = new FigureStream();
    stream.push("bell\x1b");
    expect(stream.end()).toBe("\x1b");
  });
});
