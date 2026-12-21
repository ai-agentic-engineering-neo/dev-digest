// Which skills must be applied to which changed files. A file can match several rules.
// A rule matches by path (files), or by what a source file imports (imports).
export const SKILL_RULES = [
  {
    group: 'UI',
    files: /^client\/(src|messages)\/(?!vendor\/shared\/)/,
    skills: ['frontend-architecture', 'react-best-practices', 'next-best-practices'],
  },
  {
    group: 'UI tests',
    files: /^client\/src\/(test\/|.*\.test\.tsx?$)/,
    skills: ['react-testing-library'],
  },
  {
    group: 'Next.js config',
    files: /^client\/next\.config\.\w+$/,
    skills: ['next-best-practices'],
  },
  {
    group: 'Backend architecture',
    files: /^(server|reviewer-core)\/(src|test)\/(?!db\/migrations\/)/,
    skills: ['onion-architecture'],
  },
  {
    group: 'Routes and app setup',
    files: /^server\/src\/(app|server|modules\/.*routes)\.ts$/,
    imports: /from ['"]fastify['"]/,
    skills: ['fastify-best-practices'],
  },
  {
    group: 'Database',
    files: /^server\/src\/(db\/|modules\/.*repository)/,
    imports: /from ['"]drizzle-orm/,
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
    imports: /from ['"]zod['"]/,
    skills: ['zod'],
  },
  {
    group: 'Security',
    files: /^((server|client|reviewer-core)\/src\/|\.github\/workflows\/|(server\/)?docker-compose\.yml$|[\w-]+\/package\.json$|client\/next\.config\.\w+$)/,
    skills: ['security'],
  },
];

// Files written by a tool. They are left out of the diff to read and need no skill.
export const GENERATED_FILES = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|known-layer-violations\.json)$|^server\/src\/db\/migrations\/meta\//;

// Files that hold keys. They must not be committed, and are left out of the diff so nobody reads the values.
export const SECRET_FILES = /(^|\/)\.env(\.(?!example$)[\w.-]+)?$/;

// Old layer violations that `pnpm check:layers` accepts. The list should only get shorter.
export const KNOWN_VIOLATIONS_FILE = 'server/dependency-cruiser/known-layer-violations.json';

// Once on main, a migration may already have run, so it must not change.
export const MIGRATION_FILES = /^server\/src\/db\/migrations\/[^/]+\.sql$/;

// Folders that must change together: the two copies of @devdigest/shared.
export const SHARED_COPIES = ['server/src/vendor/shared/', 'client/src/vendor/shared/'];

// Skills that are deliberately not used for review. A skill missing from both lists is reported as new.
export const SKILLS_NOT_FOR_REVIEW = {
  'engineering-insights': 'records lessons, has no code rules',
  'mermaid-diagram': 'helps to draw diagrams, has no code rules',
  'pr-self-review': 'this skill',
  'typescript-expert': 'general advice; typecheck covers the errors',
};
