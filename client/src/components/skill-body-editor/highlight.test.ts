import { describe, it, expect } from "vitest";
import { highlightMarkdown } from "./highlight";

describe("highlightMarkdown", () => {
  it("never adds or drops a character", () => {
    const source = "# Title\n\n- item **bold** x\n1. one\n```sh\n# not a heading\n```\n**a** **b**";
    const lines = highlightMarkdown(source).map((segs) => segs.map((s) => s.text).join(""));
    expect(lines).toEqual(source.split("\n"));
  });

  it("recognises headings, list markers, bold and fenced code", () => {
    const [heading, list, , code] = highlightMarkdown("## H\n- **b**\n```\n# in code");
    expect(heading).toEqual([{ text: "## H", kind: "heading" }]);
    expect(list).toEqual([
      { text: "-", kind: "marker" },
      { text: " ", kind: "text" },
      { text: "**b**", kind: "bold" },
    ]);
    expect(code).toEqual([{ text: "# in code", kind: "code" }]);
  });
});
