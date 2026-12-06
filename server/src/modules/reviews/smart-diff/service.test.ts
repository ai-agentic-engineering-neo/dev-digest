import { describe, it, expect } from 'vitest';
import { buildSmartDiff, type PrFileInput, type FindingInput } from './service.js';

describe('buildSmartDiff (REQ-3)', () => {
  describe('empty findings', () => {
    it('returns all finding_lines as [] when no findings exist', () => {
      const prFiles: PrFileInput[] = [
        { path: 'src/server.ts', additions: 10, deletions: 2 },
        { path: 'src/app.test.ts', additions: 5, deletions: 0 },
      ];
      const result = buildSmartDiff(prFiles, []);
      for (const group of result.groups) {
        for (const file of group.files) {
          expect(file.finding_lines).toEqual([]);
        }
      }
    });

    it('total_lines sums additions + deletions across all files', () => {
      const prFiles: PrFileInput[] = [
        { path: 'src/a.ts', additions: 10, deletions: 3 },
        { path: 'src/b.ts', additions: 7, deletions: 1 },
      ];
      const result = buildSmartDiff(prFiles, []);
      expect(result.split_suggestion.total_lines).toBe(21);
    });

    it('split_suggestion always has too_big: false and empty proposed_splits', () => {
      const result = buildSmartDiff([], []);
      expect(result.split_suggestion.too_big).toBe(false);
      expect(result.split_suggestion.proposed_splits).toEqual([]);
    });
  });

  describe('finding_lines populated by matching file path', () => {
    it('populates finding_lines for files with matching findings', () => {
      const prFiles: PrFileInput[] = [
        { path: 'src/service.ts', additions: 20, deletions: 5 },
        { path: 'src/helper.ts', additions: 3, deletions: 1 },
      ];
      const findings: FindingInput[] = [
        { file: 'src/service.ts', start_line: 42 },
        { file: 'src/service.ts', start_line: 100 },
        { file: 'src/helper.ts', start_line: 7 },
      ];
      const result = buildSmartDiff(prFiles, findings);

      const serviceFile = result.groups
        .flatMap((g) => g.files)
        .find((f) => f.path === 'src/service.ts');
      const helperFile = result.groups
        .flatMap((g) => g.files)
        .find((f) => f.path === 'src/helper.ts');

      expect(serviceFile?.finding_lines).toEqual([42, 100]);
      expect(helperFile?.finding_lines).toEqual([7]);
    });

    it('leaves finding_lines empty for files with no matching findings', () => {
      const prFiles: PrFileInput[] = [
        { path: 'src/unrelated.ts', additions: 1, deletions: 0 },
      ];
      const findings: FindingInput[] = [
        { file: 'src/other.ts', start_line: 5 },
      ];
      const result = buildSmartDiff(prFiles, findings);
      const file = result.groups.flatMap((g) => g.files)[0];
      expect(file?.finding_lines).toEqual([]);
    });
  });

  describe('group order and empty-group omission', () => {
    it('groups appear in fixed order: core → tests → wiring → docs → boilerplate', () => {
      const prFiles: PrFileInput[] = [
        { path: 'pnpm-lock.yaml', additions: 1, deletions: 1 },    // boilerplate
        { path: 'README.md', additions: 2, deletions: 0 },          // docs
        { path: 'tsconfig.json', additions: 1, deletions: 0 },      // wiring
        { path: 'src/app.test.ts', additions: 5, deletions: 2 },    // tests
        { path: 'src/server.ts', additions: 10, deletions: 3 },     // core
      ];
      const result = buildSmartDiff(prFiles, []);
      const roles = result.groups.map((g) => g.role);
      expect(roles).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    });

    it('omits groups with no files', () => {
      const prFiles: PrFileInput[] = [
        { path: 'src/server.ts', additions: 5, deletions: 1 },  // core only
      ];
      const result = buildSmartDiff(prFiles, []);
      const roles = result.groups.map((g) => g.role);
      expect(roles).toEqual(['core']);
      expect(result.groups).toHaveLength(1);
    });

    it('returns empty groups array when no files', () => {
      const result = buildSmartDiff([], []);
      expect(result.groups).toEqual([]);
    });
  });

  describe('file metadata preserved', () => {
    it('preserves path, additions, deletions on each file', () => {
      const prFiles: PrFileInput[] = [
        { path: 'src/feature.ts', additions: 15, deletions: 7 },
      ];
      const result = buildSmartDiff(prFiles, []);
      const file = result.groups[0]?.files[0];
      expect(file?.path).toBe('src/feature.ts');
      expect(file?.additions).toBe(15);
      expect(file?.deletions).toBe(7);
      expect(file?.pseudocode_summary).toBeNull();
    });
  });
});
