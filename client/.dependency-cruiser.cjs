/**
 * Import-boundary guard for client/ (frontend-ui-architecture skill, rule IDs FUA-*).
 * Rules: .claude/skills/frontend-ui-architecture/SKILL.md (Imports & boundaries).
 *
 *   pnpm arch:imports      # = depcruise src --config .dependency-cruiser.cjs \
 *                          #     --ignore-known .dependency-cruiser-known-violations.json --output-type err
 *
 * Needs Node ^20.12 || ^22 || >=24 (not 23). Legacy violations live in the
 * baseline file and are ignored; any NEW violation fails CI. Fixed a legacy one?
 * Regenerate the baseline (pnpm arch:imports:baseline) in the same PR.
 * There is no inline escape hatch for import rules: a justified exception goes
 * into the baseline with the reason written in the PR description.
 */

const APP = '^src/app/';
const COMPONENTS = '^src/components/';
const LIB = '^src/lib/';
const VENDOR = '^src/vendor/';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'FUA-I2-lib-inward',
      comment: 'FUA-I2 (CRITICAL): lib/ must not import components/ or app/. Move the code down or invert the dependency.',
      severity: 'error',
      from: { path: LIB },
      to: { path: `${COMPONENTS}|${APP}` },
    },
    {
      name: 'FUA-I2-components-inward',
      comment: 'FUA-I2 (CRITICAL): components/ must not import app/. Promote the route code to components/ or lib/ first (FUA-P3).',
      severity: 'error',
      from: { path: COMPONENTS },
      to: { path: APP },
    },
    {
      name: 'FUA-I2-vendor-isolated',
      comment: 'FUA-I2/I5 (CRITICAL): vendor/ (@devdigest/ui, @devdigest/shared) must not import app code.',
      severity: 'error',
      from: { path: VENDOR },
      to: { path: `${APP}|${COMPONENTS}|${LIB}` },
    },
    {
      name: 'FUA-I3-no-cross-route-components',
      comment:
        "FUA-I3 (HIGH): don't import another top-level route's _components. Promote the component to src/components/<kebab-name>/ (FUA-P3).",
      severity: 'error',
      from: { path: '^src/app/([^/]+)/' },
      to: { path: '^src/app/.*/_components/', pathNot: '^src/app/$1/' },
    },
    {
      name: 'FUA-I4-no-hooks-barrel',
      comment: 'FUA-I4 (MEDIUM): import data hooks from @/lib/hooks/<domain>, not the @/lib/hooks barrel.',
      severity: 'error',
      from: { pathNot: '^src/lib/hooks/' },
      to: { path: '^src/lib/hooks/index\\.ts$' },
    },
    {
      name: 'FUA-no-circular',
      comment: 'Circular imports between app modules hide ownership; break the cycle by moving shared code down a layer.',
      severity: 'error',
      from: { path: '^src/' },
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: ['node_modules', '\\.test\\.tsx?$', '^src/test/'] },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.json'],
    },
  },
};
