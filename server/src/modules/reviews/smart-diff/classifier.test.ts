import { describe, it, expect } from 'vitest';
import { classifyFile } from './classifier.js';
import type { SmartDiffRole } from '@devdigest/shared';

describe('classifyFile (REQ-2)', () => {
  const cases: Array<[string, SmartDiffRole]> = [
    // core — everything that doesn't match another rule
    ['src/server.ts', 'core'],
    ['src/modules/reviews/service.ts', 'core'],
    ['lib/utils/format.ts', 'core'],

    // tests
    ['src/app.test.ts', 'tests'],
    ['src/app.it.test.ts', 'tests'],
    ['src/app.spec.ts', 'tests'],
    ['src/components/Button.test.tsx', 'tests'],
    ['src/lib/test/helpers.ts', 'tests'],
    ['src/lib/tests/fixtures.ts', 'tests'],
    ['src/__tests__/integration.ts', 'tests'],
    ['e2e/README.md', 'tests'],           // e2e/ wins over docs (first-match: tests before docs)
    ['e2e/specs/login.spec.ts', 'tests'],

    // wiring
    ['index.ts', 'wiring'],
    ['src/index.js', 'wiring'],
    ['tsconfig.json', 'wiring'],
    ['tsconfig.build.json', 'wiring'],
    ['vite.config.ts', 'wiring'],
    ['jest.config.js', 'wiring'],
    ['.eslintrc.js', 'wiring'],
    ['.eslintrc.json', 'wiring'],
    ['.env', 'wiring'],
    ['.env.local', 'wiring'],
    ['docker-compose.yml', 'wiring'],
    ['docker-compose.override.yml', 'wiring'],
    ['.github/workflows/ci.yml', 'wiring'],
    ['.claude/skills/security/SKILL.md', 'wiring'],  // .claude/ wins over docs (first-match: wiring before docs)

    // docs
    ['README.md', 'docs'],
    ['CHANGELOG.md', 'docs'],
    ['LICENSE', 'docs'],
    ['docs/plan.md', 'docs'],
    ['docs/api/reference.md', 'docs'],
    ['src/DESIGN.md', 'docs'],

    // boilerplate
    ['pnpm-lock.yaml', 'boilerplate'],
    ['package-lock.json', 'boilerplate'],
    ['yarn.lock', 'boilerplate'],
    ['some.lock', 'boilerplate'],
    ['dist/bundle.js', 'boilerplate'],
    ['dist/index.d.ts', 'boilerplate'],
    ['build/output.js', 'boilerplate'],
    ['__tests__/__snapshots__/x.snap', 'boilerplate'],
    ['src/__snapshots__/App.snap', 'boilerplate'],
    ['src/generated/api.generated.ts', 'boilerplate'],
    ['dist/app.min.js', 'boilerplate'],
  ];

  for (const [path, expected] of cases) {
    it(`"${path}" → ${expected}`, () => {
      expect(classifyFile(path)).toBe(expected);
    });
  }
});
