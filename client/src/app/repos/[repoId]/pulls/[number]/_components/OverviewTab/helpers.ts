/* Overview helpers. GitHub PR bodies (dependabot, templates) mix markdown with
   raw HTML (<details>, <h2>, <li>, <code>…). The shared <Markdown> renderer shows
   raw HTML as literal text, so the HTML is converted to plain markdown first.
   Every pattern below is linear (no nested quantifiers) so a hostile body can't
   trigger catastrophic backtracking. */

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

const MAX_BODY_CHARS = 20_000;

export function descriptionToMarkdown(body: string): string {
  let t = body.slice(0, MAX_BODY_CHARS);
  t = t.replace(/<!--[\s\S]*?-->/g, "");
  t = t.replace(/<summary[^<>]*>([\s\S]*?)<\/summary>/gi, "\n**$1**\n");
  t = t.replace(/<h([1-6])[^<>]*>([\s\S]*?)<\/h\1>/gi, (_m, n: string, text: string) => `\n${"#".repeat(Number(n))} ${text.trim()}\n`);
  t = t.replace(/<a\s[^<>]*?href="([^"<>]*)"[^<>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)");
  t = t.replace(/<code[^<>]*>([\s\S]*?)<\/code>/gi, "`$1`");
  t = t.replace(/<li[^<>]*>/gi, "\n- ");
  t = t.replace(/<br\s*\/?>/gi, "\n");
  t = t.replace(/<\/(p|div|ul|ol|li|blockquote|details|summary|h[1-6])>/gi, "\n");
  t = t.replace(/<\/?[a-zA-Z][^<>]*>/g, "");
  t = t.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITIES[e] ?? e);
  return t.replace(/\n{3,}/g, "\n\n").trim();
}
