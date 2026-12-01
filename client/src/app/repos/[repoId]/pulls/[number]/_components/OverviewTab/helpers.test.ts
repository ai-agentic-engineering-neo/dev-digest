import { describe, expect, it } from "vitest";
import { descriptionToMarkdown } from "./helpers";

describe("descriptionToMarkdown", () => {
  it("turns dependabot HTML into markdown", () => {
    const html =
      '<details>\n<summary>Release notes</summary>\n<p><em>Sourced from <a href="https://x.dev/r">zod\'s releases</a>.</em></p>\n<blockquote>\n<h2>v4.6.7</h2>\n<ul>\n<li>b500a2e <code>4.6.7</code></li>\n</ul>\n</blockquote>\n</details>';
    const md = descriptionToMarkdown(html);
    expect(md).toContain("**Release notes**");
    expect(md).toContain("## v4.6.7");
    expect(md).toContain("- b500a2e `4.6.7`");
    expect(md).toContain("[zod's releases](https://x.dev/r)");
    expect(md).not.toMatch(/<\/?(details|summary|blockquote|ul|li|h2|p)>/);
  });

  it("drops comments, keeps plain markdown and decodes entities last", () => {
    expect(descriptionToMarkdown("<!-- tpl -->Fixes #1 &amp; more\n\n\n\n- [x] done")).toBe(
      "Fixes #1 & more\n\n- [x] done",
    );
    expect(descriptionToMarkdown("a &lt;script&gt; b")).toBe("a <script> b");
  });

  it("handles unclosed tags in linear time", () => {
    const evil = "<a ".repeat(5000) + "<h1" + "x".repeat(5000);
    const t = Date.now();
    descriptionToMarkdown(evil);
    expect(Date.now() - t).toBeLessThan(500);
  });
});
