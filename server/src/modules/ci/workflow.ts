import type { CiPostAs, CiTrigger } from '@devdigest/shared';
import { PINNED_ACTIONS } from './constants.js';

const TRIGGER_ORDER: CiTrigger[] = ['opened', 'synchronize', 'reopened'];

export interface WorkflowInput {
  triggers: CiTrigger[];
  postAs: CiPostAs;
}

/**
 * The GitHub Actions workflow text. Pure: PR-derived values reach the runner only
 * through step `env`, secrets only as `${{ secrets.* }}` references, actions by SHA.
 */
export function renderWorkflow({ triggers, postAs }: WorkflowInput): string {
  const types = TRIGGER_ORDER.filter((t) => triggers.includes(t)).join(', ');
  const { checkout, setupNode, uploadArtifact } = PINNED_ACTIONS;
  return `name: DevDigest Review
on:
  pull_request:
    types: [${types}]
permissions:
  contents: read
  pull-requests: write
jobs:
  review:
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@${checkout.sha} # ${checkout.version}
        with:
          persist-credentials: false
      - uses: actions/setup-node@${setupNode.sha} # ${setupNode.version}
        with:
          node-version: '22'
      - name: Run DevDigest review
        run: node .devdigest/runner/index.js
        env:
          OPENROUTER_API_KEY: \${{ secrets.OPENROUTER_API_KEY }}
          GITHUB_TOKEN: \${{ github.token }}
          PR_NUMBER: \${{ github.event.pull_request.number }}
          DEVDIGEST_POST_AS: ${postAs}
      - name: Upload result
        if: always()
        uses: actions/upload-artifact@${uploadArtifact.sha} # ${uploadArtifact.version}
        with:
          name: devdigest-result
          path: devdigest-result.json
          if-no-files-found: ignore
`;
}
