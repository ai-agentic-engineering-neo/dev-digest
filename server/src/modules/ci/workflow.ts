import type { CiPostAs, CiTrigger } from '@devdigest/shared';
import { ARTIFACT_FILE, ARTIFACT_NAME, GENERATOR_VERSION } from './constants.js';

export interface WorkflowOptions {
  postAs: CiPostAs;
  triggers: CiTrigger[];
}

/**
 * Generated GitHub Actions workflow. Every `run:` block is constant; the only
 * `${{ }}` expressions sit in `env:` and reference trusted event fields or secrets.
 */
export function renderWorkflow(opts: WorkflowOptions): string {
  const prLevel = opts.postAs === 'none' ? 'read' : 'write';
  return `# devdigest-workflow: v${GENERATOR_VERSION}
name: DevDigest review

on:
  pull_request:
    types: [${opts.triggers.join(', ')}]

permissions:
  contents: read
  pull-requests: ${prLevel}

jobs:
  review:
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - name: Restore .devdigest from the base commit
        env:
          BASE_SHA: \${{ github.event.pull_request.base.sha }}
        run: |
          git fetch --no-tags --depth=1 origin "$BASE_SHA"
          rm -rf .devdigest
          if git cat-file -e "$BASE_SHA:.devdigest"; then
            git checkout "$BASE_SHA" -- .devdigest
          fi
      - name: DevDigest review
        env:
          OPENROUTER_API_KEY: \${{ secrets.OPENROUTER_API_KEY }}
          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}
          PR_NUMBER: \${{ github.event.pull_request.number }}
          DEVDIGEST_POST_AS: ${opts.postAs}
        run: |
          if [ ! -f .devdigest/runner/index.js ]; then
            echo "::notice::DevDigest runner is not installed in this repository; skipping the review."
            exit 0
          fi
          node .devdigest/runner/index.js
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: ${ARTIFACT_NAME}
          path: ${ARTIFACT_FILE}
          if-no-files-found: ignore
`;
}
