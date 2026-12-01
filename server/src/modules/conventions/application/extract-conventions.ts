import { isDecided, type NewConvention } from '../domain/convention.js';
import { dedupeProposals } from '../domain/dedupe.js';
import { noneVerified, noSamples, repoNotCloned } from '../domain/errors.js';
import { verifyProposals } from '../domain/evidence.js';
import {
  buildSampleInput,
  inputCandidates,
  SAMPLE_INPUT_LIMITS,
  type ReadCandidate,
  type SampleInput,
} from '../domain/sample-input.js';
import type { ConventionListing } from './list-conventions.js';
import type {
  Clock,
  CloneReader,
  ConventionExtractor,
  ConventionsUnitOfWork,
  FeatureModels,
  Logger,
  RepoCheckout,
  RepoLookup,
  SampleSource,
} from './ports.js';
import { requireRepo } from './require-repo.js';

export interface ExtractionOutcome extends ConventionListing {
  /** Proposals that failed evidence verification. */
  dropped: number;
}

export class ExtractConventions {
  constructor(
    private readonly deps: {
      repos: RepoLookup;
      samples: SampleSource;
      clone: CloneReader;
      models: FeatureModels;
      extractor: ConventionExtractor;
      uow: ConventionsUnitOfWork;
      clock: Clock;
      logger: Logger;
    },
  ) {}

  async execute(cmd: { workspaceId: string; repoId: string }): Promise<ExtractionOutcome> {
    const { workspaceId, repoId } = cmd;
    const repo = await requireRepo(this.deps.repos, workspaceId, repoId);
    if (!repo.clonePath) throw repoNotCloned();

    const input = await this.readInput(repoId, repo);
    if (input.sampleCount === 0) throw noSamples();
    const sha = await this.headSha(repo);

    const model = await this.deps.models.resolveFeatureModel(workspaceId, 'conventions');
    const proposals = await this.deps.extractor.extract({ files: input.files, model });
    const { verified, dropped } = verifyProposals(proposals, input.files);
    if (verified.length === 0) throw noneVerified();

    const scan = { sampleCount: input.sampleCount, scannedAt: this.deps.clock.now() };
    return this.deps.uow.run(async ({ conventions }) => {
      await conventions.lockForWrite(workspaceId, repoId);
      const decided = (await conventions.list(workspaceId, repoId)).filter(isDecided);
      await conventions.deletePending(workspaceId, repoId);
      const fresh: NewConvention[] = dedupeProposals(verified, decided).map((v) => ({
        ...v,
        evidenceSha: sha,
        status: 'pending',
        accepted: false,
      }));
      await conventions.insertMany(workspaceId, repoId, fresh);
      await conventions.markScanned(workspaceId, repoId, scan);
      return { items: await conventions.list(workspaceId, repoId), scan, dropped };
    });
  }

  private async readInput(repoId: string, repo: RepoCheckout): Promise<SampleInput> {
    const ranked = await this.deps.samples.getConventionSamples(repoId, SAMPLE_INPUT_LIMITS.samples);
    const read = await Promise.all(
      inputCandidates(ranked).map(
        async (candidate): Promise<ReadCandidate> => ({
          ...candidate,
          content: await this.deps.clone.readFile(repo, candidate.path).catch(() => null),
        }),
      ),
    );
    return buildSampleInput(read);
  }

  /** The evidence is still valid without a sha, so a failure here does not stop the scan. */
  private async headSha(repo: RepoCheckout): Promise<string | null> {
    try {
      return await this.deps.clone.currentHead(repo);
    } catch (err) {
      this.deps.logger.warn({ repo: repo.fullName, err: String(err) }, 'conventions: no HEAD sha');
      return null;
    }
  }
}
