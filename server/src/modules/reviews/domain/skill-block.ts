/** How one skill appears in the review prompt. */
export function formatSkillBlock(skill: {
  name: string;
  type: string;
  description: string;
  body: string;
}): string {
  const description = skill.description.trim();
  // Every line stays inside the quote; an empty description has no quote line.
  const quote = description ? `\n> ${description.replace(/\r?\n/g, '\n> ')}` : '';
  return `### ${skill.name} (${skill.type})${quote}\n\n${skill.body}`;
}
