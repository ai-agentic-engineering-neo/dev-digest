import type {
  AuthProvider,
  SecretsProvider,
  GitHubClient,
  GitClient,
  CodeIndex,
  Embedder,
  LLMProvider,
} from '@devdigest/shared';
import type { AppConfig } from './config.js';
import type { Db } from '../db/client.js';
import { JobRunner } from './jobs.js';
import { runBus, type RunBus } from './sse.js';
import { LocalSecretsProvider } from '../adapters/secrets/local.js';
import { LocalNoAuthProvider } from '../adapters/auth/local.js';
import { OctokitGitHubClient } from '../adapters/github/octokit.js';
import { SimpleGitClient } from '../adapters/git/simple-git.js';
import { parseUnifiedDiff } from '../adapters/git/diff-parser.js';
import { RipgrepCodeIndex } from '../adapters/codeindex/ripgrep.js';
import { OpenAIProvider } from '../adapters/llm/openai.js';
import { AnthropicProvider } from '../adapters/llm/anthropic.js';
import { OpenAIEmbedder } from '../adapters/embedder/openai.js';
import { OpenRouterProvider } from '@devdigest/reviewer-core';
import { estimateCost } from '../adapters/llm/pricing.js';
import { PriceBook } from './price-book.js';
import { NotConfiguredError } from './errors.js';
import { AgentsRepository } from '../modules/agents/repository.js';
import { RepoRepository } from '../modules/repos/repository.js';
import { PullsRepository } from '../modules/pulls/repository.js';
import { ReviewRepository } from '../modules/reviews/repository.js';
import { ReviewService } from '../modules/reviews/service.js';
import { SkillsRepository } from '../modules/skills/repository.js';
import { SkillsService } from '../modules/skills/service.js';
import { ProjectContextService } from '../modules/project-context/service.js';
import { NodeDocFileSystem } from '../adapters/context-docs/index.js';
import { ConventionsRepository, InMemoryScanLog } from '../modules/conventions/repository.js';
import { ConventionsService } from '../modules/conventions/service.js';
import { IntentRepository } from '../modules/intent/repository.js';
import { IntentService } from '../modules/intent/service.js';
import { BlastService } from '../modules/blast/service.js';
import { BriefService } from '../modules/brief/service.js';
import { BriefRepository } from '../modules/brief/repository.js';
import { EvalService } from '../modules/eval/service.js';
import { EvalRepository } from '../modules/eval/repository.js';
import type { Logger as EvalLogger } from '../modules/eval/ports.js';
import { MAX_DOC_BYTES } from '../modules/intent/constants.js';
import { SettingsRepository } from '../modules/settings/repository.js';
import { resolveFeatureModel } from '../modules/settings/feature-models.js';
import { FflateArchiveReader, YamlFrontmatterParser } from '../adapters/skill-import/index.js';
import type { RepoIntel } from '../modules/repo-intel/types.js';
import { RepoIntelService } from '../modules/repo-intel/service.js';
import { RepoIntelRepository } from '../modules/repo-intel/repository.js';
import { runFullIndex } from '../modules/repo-intel/pipeline/full.js';
import { runIncremental } from '../modules/repo-intel/pipeline/incremental.js';
import {
  langForFile,
  parseImports,
  parseInvocationHeads,
  parseSymbols,
} from '../adapters/astgrep/index.js';
import { extractEndpoints } from '../adapters/codeindex/extract.js';
import { readContainedFile } from './contained-read.js';
import { type DepGraph, DepCruiseGraph } from '../adapters/depgraph/index.js';
import { type Tokenizer, TiktokenTokenizer } from '../adapters/tokenizer/index.js';
import { FileRunnerBundle, FflateZipWriter, YamlTextWriter } from '../adapters/ci/index.js';
import type { CiActions, RunnerBundle, YamlWriter, ZipWriter } from '../modules/ci/index.js';

/**
 * DI container. One per app instance. Holds config, db, the JobRunner,
 * the SSE bus, and lazily-constructed adapters resolved through SecretsProvider.
 *
 * Tests construct a container with `overrides` to inject mock adapters; the
 * Services depend on these interfaces, not the concrete classes.
 */
export interface ContainerOverrides {
  secrets?: SecretsProvider;
  auth?: AuthProvider;
  github?: GitHubClient;
  git?: GitClient;
  codeIndex?: CodeIndex;
  embedder?: Embedder;
  /** Pre-built providers by id (skip key lookup). */
  llm?: Partial<Record<'openai' | 'anthropic' | 'openrouter', LLMProvider>>;
  /** repo-intel facade (T1.1+) — tests inject mock RepoIntel implementations. */
  repoIntel?: RepoIntel;
  /** repo-intel T3 adapters — only the indexer pipeline reads these. */
  depgraph?: DepGraph;
  tokenizer?: Tokenizer;
  /** GitHub Actions read side for the CI ingest (tests share the MockGitHubClient). */
  githubActions?: CiActions;
  /** The built CI runner text (tests inject a fake). */
  runnerBundle?: RunnerBundle;
}

export class Container {
  readonly config: AppConfig;
  readonly db: Db;
  readonly secrets: SecretsProvider;
  readonly auth: AuthProvider;
  readonly jobs: JobRunner;
  readonly runBus: RunBus;

  private _git?: GitClient;
  private _github?: GitHubClient;
  private _octokit?: OctokitGitHubClient;
  private _runnerBundle?: RunnerBundle;
  private _codeIndex?: CodeIndex;
  private _embedder?: Embedder;
  private llmCache = new Map<string, LLMProvider>();

  // Shared repositories for cross-cutting entities (agents, reviews/pulls,
  // runs). Constructed here, in the composition root, so consuming modules use
  // `container.agentsRepo` instead of reaching into another module's folder.
  private _agentsRepo?: AgentsRepository;
  private _repoStore?: RepoRepository;
  private _projectContextService?: ProjectContextService;
  private _pullStore?: PullsRepository;
  private _reviewRepo?: ReviewRepository;
  private _reviewService?: ReviewService;
  private _skillsRepo?: SkillsRepository;
  private _skillsService?: SkillsService;
  private _conventionsService?: ConventionsService;
  private _intentService?: IntentService;
  private _intentStore?: IntentRepository;
  private _blastService?: BlastService;
  private _briefService?: BriefService;
  private _evalService?: EvalService;
  /** Late-bound like the job logger: the container is built before the app logger exists. */
  private evalLogger?: EvalLogger;
  private _repoIntelService?: RepoIntelService;
  private _depgraph?: DepGraph;
  private _tokenizer?: Tokenizer;
  private _priceBook?: PriceBook;

  constructor(config: AppConfig, db: Db, private overrides: ContainerOverrides = {}) {
    this.config = config;
    this.db = db;
    this.secrets = overrides.secrets ?? new LocalSecretsProvider(config.secretsPath);
    this.auth = overrides.auth ?? new LocalNoAuthProvider(db);
    this.runBus = runBus;
    this.jobs = new JobRunner(db);
  }

  get git(): GitClient {
    if (this.overrides.git) return this.overrides.git;
    this._git ??= new SimpleGitClient(this.config.cloneDir, {
      getToken: () => this.secrets.get('GITHUB_TOKEN'),
    });
    return this._git;
  }

  /** Unified-diff text → `UnifiedDiff`. Pure; lives with the git adapter. */
  readonly parseDiff = parseUnifiedDiff;

  get agentsRepo(): AgentsRepository {
    return (this._agentsRepo ??= new AgentsRepository(this.db));
  }

  /** The `repos` table. Shared by the repos and workspace modules. */
  /** Project-context reader (M5): lists and reads a clone's documents. */
  get projectContextService(): ProjectContextService {
    return (this._projectContextService ??= new ProjectContextService({
      repos: this.repoStore,
      fs: new NodeDocFileSystem(),
      head: (repo) => this.git.currentHead(repo).catch(() => null),
      globs: this.config.projectContextGlobs,
      usage: { agents: this.agentsRepo, skills: this.skillsRepo },
    }));
  }

  get repoStore(): RepoRepository {
    return (this._repoStore ??= new RepoRepository(this.db));
  }

  /** Imported pull requests. Shared by the pulls and polling modules. */
  get pullStore(): PullsRepository {
    return (this._pullStore ??= new PullsRepository(this.db));
  }

  get reviewRepo(): ReviewRepository {
    return (this._reviewRepo ??= new ReviewRepository(this.db));
  }

  /**
   * The review use cases, built once and shared: its launch queue serializes the
   * "already running for this PR and agent" check, so the reviews routes and the
   * multi-agent launch must use the same instance.
   */
  get reviewService(): ReviewService {
    return (this._reviewService ??= new ReviewService({
      store: this.reviewRepo,
      pulls: this.pullStore,
      repos: this.repoStore,
      agents: this.agentsRepo,
      llm: (provider) => this.llm(provider),
      git: this.git,
      parseDiff: this.parseDiff,
      repoIntel: this.repoIntel,
      events: this.runBus,
      skills: this.skillsService,
      tokens: this.tokenizer,
      agentContext: this.agentsRepo,
      skillContext: this.skillsRepo,
      projectContext: this.projectContextService,
      intent: (workspaceId, prId, log) => this.intentService.forReview(workspaceId, prId, log),
    }));
  }

  /**
   * Skills and their versions (M2). The skills service writes through it; the
   * agents module checks link ids and reads link display fields with it.
   */
  get skillsRepo(): SkillsRepository {
    return (this._skillsRepo ??= new SkillsRepository(this.db));
  }

  /**
   * Skills use cases (M2). Shared: the skills routes serve it, and the review
   * run reads `effectiveSkills` from it (agent link ids from `agentsRepo`,
   * skill content from `skillsRepo`).
   */
  get skillsService(): SkillsService {
    return (this._skillsService ??= new SkillsService({
      skills: this.skillsRepo,
      tokens: this.tokenizer,
      archive: this.skillArchive,
      frontmatter: this.skillFrontmatter,
      links: this.agentsRepo,
      context: this.skillsRepo,
      contextListing: (ws, repoId) => this.projectContextService.listedPaths(ws, repoId),
    }));
  }

  /**
   * Conventions Extractor (M2). Samples files through the repo-intel facade,
   * reads them from the clone, calls the `conventions` feature model once and
   * saves accepted candidates as an `extracted` skill via the skills service.
   */
  get conventionsService(): ConventionsService {
    return (this._conventionsService ??= new ConventionsService({
      store: new ConventionsRepository(this.db),
      repos: this.repoStore,
      samples: (repoId, n) => this.repoIntel.getConventionSamples(repoId, n),
      readFile: (clonePath, file) => readContainedFile(clonePath, file),
      llm: (provider) => this.llm(provider),
      model: (workspaceId) =>
        resolveFeatureModel(new SettingsRepository(this.db), workspaceId, 'conventions'),
      writeSkill: (workspaceId, input, evidence) =>
        this.skillsService.create(workspaceId, input, 'extracted', evidence),
      scans: new InMemoryScanLog(),
    }));
  }

  /**
   * PR intent (M3). Shared: the intent routes serve it, and the review run calls
   * `forReview` before its first agent. Gathers sources from the stored PR and
   * GitHub, classifies with the `review_intent` feature model.
   */
  get intentService(): IntentService {
    return (this._intentService ??= new IntentService({
      store: this.intentStore,
      pulls: this.pullStore,
      repos: this.repoStore,
      github: () => this.github(),
      readClone: (root, rel) => readContainedFile(root, rel, { maxBytes: MAX_DOC_BYTES }),
      llm: (provider) => this.llm(provider),
      model: (workspaceId) =>
        resolveFeatureModel(new SettingsRepository(this.db), workspaceId, 'review_intent'),
    }));
  }

  /** The PR intent store, shared by the intent service and the brief. */
  get intentStore(): IntentRepository {
    return (this._intentStore ??= new IntentRepository(this.db));
  }

  /** Blast radius (M4): the blast routes and the brief read it through this one service. */
  get blastService(): BlastService {
    return (this._blastService ??= new BlastService({
      pulls: this.pullStore,
      intel: this.repoIntel,
      repos: this.repoStore,
      github: () => this.github(),
    }));
  }

  setEvalLogger(log: EvalLogger): void {
    this.evalLogger = log;
  }

  /** Eval pipeline (M6): cases, frozen-snapshot runs, scoring in code. */
  get evalService(): EvalService {
    if (!this._evalService) {
      const repo = new EvalRepository(this.db);
      this._evalService = new EvalService({
        cases: repo,
        runs: repo,
        findings: this.reviewRepo,
        pulls: this.pullStore,
        agents: this.agentsRepo,
        skills: this.skillsService,
        llm: (provider) => this.llm(provider),
        parseDiff: this.parseDiff,
        clock: () => new Date(),
        logger: {
          info: (obj, msg) => this.evalLogger?.info(obj, msg),
          warn: (obj, msg) => this.evalLogger?.warn(obj, msg),
          error: (obj, msg) => this.evalLogger?.error(obj, msg),
        },
      });
    }
    return this._evalService;
  }

  /**
   * PR brief (M5). One structured model call over facts that already exist; the
   * `risk_brief` feature model, the LLM and the documents reader are resolved per call.
   */
  get briefService(): BriefService {
    return (this._briefService ??= new BriefService({
      pulls: this.pullStore,
      intent: (prId) => this.intentStore.get(prId),
      blast: (workspaceId, prId) => this.blastService.forPull(workspaceId, prId),
      reviews: this.reviewRepo,
      attachments: this.agentsRepo,
      docs: this.projectContextService,
      store: new BriefRepository(this.db),
      tokens: this.tokenizer,
      llm: (provider) => this.llm(provider),
      model: (workspaceId) =>
        resolveFeatureModel(new SettingsRepository(this.db), workspaceId, 'risk_brief'),
      clock: () => new Date(),
    }));
  }

  /** In-memory zip reader for the skill import (M2). Stateless. */
  readonly skillArchive = new FflateArchiveReader();

  /** YAML frontmatter parser for the skill import (M2). Stateless. */
  readonly skillFrontmatter = new YamlFrontmatterParser();

  get codeIndex(): CodeIndex {
    if (this.overrides.codeIndex) return this.overrides.codeIndex;
    this._codeIndex ??= new RipgrepCodeIndex(this.git);
    return this._codeIndex;
  }

  /**
   * The repo-intel facade (T1.1). All higher-level features (reviews,
   * blast/onboarding migrations, phantom-gate) code against this interface.
   * Tests inject a mock via `ContainerOverrides.repoIntel`.
   */
  get repoIntel(): RepoIntel {
    return this.overrides.repoIntel ?? this.repoIntelService;
  }

  /**
   * The real repo-intel service. It owns the index/refresh/resync job
   * handlers, so the routes plugin uses it even when a test replaces the read
   * facade above. Composed here: the store, the indexing pipeline, the
   * parsers and the clone reader are infrastructure the service only knows as
   * ports. Adapters are reached through the getters at call time, so test
   * overrides and lazy construction behave as before.
   */
  get repoIntelService(): RepoIntelService {
    if (this._repoIntelService) return this._repoIntelService;
    const store = new RepoIntelRepository(this.db);
    this._repoIntelService = new RepoIntelService({
      store,
      indexer: {
        runFull: (repoId) => runFullIndex(this, store, { repoId }),
        runIncremental: (repoId) => runIncremental(this, store, { repoId }),
      },
      parser: { langForFile, parseSymbols, parseImports, parseInvocationHeads, extractEndpoints },
      readCloneFile: readContainedFile,
      git: { sync: (repo, branch) => this.git.sync(repo, branch) },
      codeIndex: {
        symbols: (repo) => this.codeIndex.symbols(repo),
        references: (repo, symbol) => this.codeIndex.references(repo, symbol),
      },
      jobs: this.jobs,
      enabled: this.config.repoIntelEnabled,
    });
    return this._repoIntelService;
  }

  /** Import-graph builder (dependency-cruiser). T3 indexer pipeline only. */
  get depgraph(): DepGraph {
    if (this.overrides.depgraph) return this.overrides.depgraph;
    this._depgraph ??= new DepCruiseGraph();
    return this._depgraph;
  }

  /** Token counter (js-tiktoken): repo-map budget, skill token counts, run skill tokens. */
  get tokenizer(): Tokenizer {
    if (this.overrides.tokenizer) return this.overrides.tokenizer;
    this._tokenizer ??= new TiktokenTokenizer();
    return this._tokenizer;
  }

  /**
   * Live OpenRouter pricing for cost attribution. The lister builds a bare
   * OpenRouter provider just for `/models` (no estimator needed) and degrades to
   * `[]` when no key is configured; the static `estimateCost` table is the
   * fallback for OpenAI/Anthropic and a cold/cold-failed cache.
   */
  get priceBook(): PriceBook {
    this._priceBook ??= new PriceBook(async () => {
      try {
        const key = await this.secrets.get('OPENROUTER_API_KEY');
        if (!key) return [];
        return await new OpenRouterProvider(key).listModels();
      } catch {
        return [];
      }
    }, estimateCost);
    return this._priceBook;
  }

  async github(): Promise<GitHubClient> {
    if (this.overrides.github) return this.overrides.github;
    this._github ??= await this.octokit();
    return this._github;
  }

  /** The GitHub Actions read side of the CI ingest: the override, else the cached Octokit client. */
  async githubActions(): Promise<CiActions> {
    return this.overrides.githubActions ?? (await this.octokit());
  }

  /** The built CI runner: the override, else the file at `config.runnerBundlePath`. */
  get runnerBundle(): RunnerBundle {
    return (this._runnerBundle ??= this.overrides.runnerBundle ?? new FileRunnerBundle(this.config.runnerBundlePath));
  }

  /** Writers of the CI export (manifest YAML, zip download). */
  readonly ciYaml: YamlWriter = new YamlTextWriter();
  readonly ciZip: ZipWriter = new FflateZipWriter();

  private async octokit(): Promise<OctokitGitHubClient> {
    if (this._octokit) return this._octokit;
    const token = await this.secrets.get('GITHUB_TOKEN');
    if (!token) throw new NotConfiguredError('GITHUB_TOKEN is not configured');
    this._octokit = new OctokitGitHubClient(token);
    return this._octokit;
  }

  /** Resolve an LLM provider by id; constructs from the secret key, cached. */
  async llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    const cached = this.llmCache.get(id);
    if (cached) return cached;
    const provider = await this.buildLlm(id);
    this.llmCache.set(id, provider);
    return provider;
  }

  /**
   * S11 (security hardening) — a provider built from a CANDIDATE key,
   * neither read from nor written to the secrets store and not cached. Used
   * by "Test connection" so a typo is verified before it can overwrite a
   * working key.
   */
  async llmWithKey(id: 'openai' | 'anthropic' | 'openrouter', key: string): Promise<LLMProvider> {
    const injected = this.overrides.llm?.[id];
    if (injected) return injected;
    return this.buildLlm(id, key);
  }

  /** S11 — a GitHub client for a candidate token, not persisted or cached. */
  githubWithToken(token: string): GitHubClient {
    return this.overrides.github ?? new OctokitGitHubClient(token);
  }

  private async buildLlm(
    id: 'openai' | 'anthropic' | 'openrouter',
    keyOverride?: string,
  ): Promise<LLMProvider> {
    if (id === 'openai') {
      const key = keyOverride ?? (await this.secrets.get('OPENAI_API_KEY'));
      if (!key) throw new NotConfiguredError('OPENAI_API_KEY is not configured');
      return new OpenAIProvider(key);
    }
    if (id === 'openrouter') {
      // Single OpenRouter provider lives in reviewer-core (shared with the CI
      // runner); inject the PriceBook so cost attribution uses LIVE OpenRouter
      // prices (with the static table as a fallback) rather than a hardcoded one.
      const key = keyOverride ?? (await this.secrets.get('OPENROUTER_API_KEY'));
      if (!key) throw new NotConfiguredError('OPENROUTER_API_KEY is not configured');
      return new OpenRouterProvider(key, {
        estimateCost: (model, tokensIn, tokensOut) =>
          this.priceBook.estimate(model, tokensIn, tokensOut),
      });
    }
    const key = keyOverride ?? (await this.secrets.get('ANTHROPIC_API_KEY'));
    if (!key) throw new NotConfiguredError('ANTHROPIC_API_KEY is not configured');
    return new AnthropicProvider(key);
  }

  async embedder(): Promise<Embedder> {
    // Injected embedders (tests) always win. Otherwise embeddings are gated by
    // config: when disabled we throw BEFORE constructing the OpenAI client, so
    // the app makes ZERO OpenAI requests. All callers wrap this in try/catch and
    // degrade gracefully (memory/RAG simply returns no hits).
    if (this.overrides.embedder) return this.overrides.embedder;
    if (!this.config.embeddingsEnabled) {
      throw new NotConfiguredError('Embeddings are disabled (set EMBEDDINGS_ENABLED=true to enable memory/RAG)');
    }
    if (this._embedder) return this._embedder;
    const openai = await this.llm('openai');
    this._embedder = new OpenAIEmbedder(openai);
    return this._embedder;
  }

  /**
   * Drop cached provider clients so the next resolve picks up changed secrets.
   * Call after persisting a new API key/PAT via SecretsProvider.set.
   */
  invalidateSecretCaches(): void {
    this.llmCache.clear();
    this._github = undefined;
    this._octokit = undefined;
    this._embedder = undefined;
  }
}
