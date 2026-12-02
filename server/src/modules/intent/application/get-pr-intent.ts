import { NotFoundError } from '../../../kernel/errors.js';
import type { PrIntent } from '../domain/intent.js';
import { canonicalPrInputs } from '../domain/staleness.js';
import type { Hasher, IntentRepository, PullEvidenceReader } from './ports.js';

/** The stored intent and whether the PR changed since. Computes nothing, no network. */
export class GetPrIntent {
  constructor(
    private readonly deps: {
      intents: IntentRepository;
      pulls: PullEvidenceReader;
      hasher: Hasher;
    },
  ) {}

  async execute(query: {
    workspaceId: string;
    prId: string;
  }): Promise<{ intent: PrIntent; stale: boolean } | null> {
    const { workspaceId, prId } = query;
    const pull = await this.deps.pulls.load(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const intent = await this.deps.intents.get(workspaceId, prId);
    if (!intent) return null;
    return { intent, stale: intent.prHash !== this.deps.hasher.sha256(canonicalPrInputs(pull)) };
  }
}
