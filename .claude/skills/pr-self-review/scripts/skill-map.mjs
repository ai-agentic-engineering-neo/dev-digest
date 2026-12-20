// Which skills must be applied to which changed files. A file can match several rules.
export const SKILL_RULES = [
  {
    group: 'UI',
    files: /^client\/(src|messages)\/(?!vendor\/shared\/)/,
    skills: ['frontend-architecture', 'react-best-practices', 'next-best-practices', 'react-testing-library'],
  },
  {
    group: 'Backend architecture',
    files: /^(server|reviewer-core)\/(src|test)\/(?!db\/migrations\/)/,
    skills: ['onion-architecture'],
  },
  {
    group: 'Routes and app setup',
    files: /^server\/src\/(app|server|modules\/.*routes)\.ts$/,
    skills: ['fastify-best-practices'],
  },
  {
    group: 'Database',
    files: /^server\/src\/(db\/|modules\/.*repository)/,
    skills: ['drizzle-orm-patterns'],
  },
  {
    group: 'Tables and migrations',
    files: /^server\/src\/db\/(schema|migrations)/,
    skills: ['postgresql-table-design'],
  },
  {
    group: 'Contracts and schemas',
    files: /^((server|client)\/src\/vendor\/shared\/|client\/src\/.*schemas?\.ts$|server\/src\/modules\/.*(routes|schemas)\.ts$)/,
    skills: ['zod'],
  },
  {
    group: 'Security',
    files: /^((server|client|reviewer-core)\/src\/|\.github\/workflows\/|docker-compose\.yml$)/,
    skills: ['security'],
  },
];

// Skills that are deliberately not used for review. A skill missing from both lists is reported as new.
export const SKILLS_NOT_FOR_REVIEW = {
  'engineering-insights': 'records lessons, has no code rules',
  'mermaid-diagram': 'helps to draw diagrams, has no code rules',
  'pr-self-review': 'this skill',
  'typescript-expert': 'general advice; typecheck covers the errors',
};
