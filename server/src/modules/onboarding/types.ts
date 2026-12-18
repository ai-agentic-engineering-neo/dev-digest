import type {
  OnboardingComponent,
  OnboardingCoverage,
  OnboardingErrorCode,
  OnboardingGenerationStatus,
  OnboardingStatement,
  OnboardingTask,
  OnboardingTour,
} from '@devdigest/shared';

/** Per-class redaction counts (`coverage.redactions.*`). */
import type { RedactionCounts } from '../_shared/redact.js';
export type { RedactionCounts };

/** One allowlisted file that was read (text already redacted by the caller). */
export interface ManifestFile {
  path: string;
  text: string;
}

export interface ScoredFile {
  path: string;
  pagerank: number;
  hotness: number;
  /** `pagerank * (1 + hotness)` (AC-8). */
  score: number;
}

/** One closed RUN_STEPS entry (AC-6). */
export interface RunStep {
  id: string;
  command: string;
}

/** A CRITICAL_SET / READING_SET member; `id` is the id `c<i>` (critical) or `r<i>` (reading). */
export interface Candidate {
  id: string;
  path: string;
  score: number;
}

export interface DiagramNode {
  /** Node index (`n<index>` in the Mermaid source). */
  index: number;
  /** Directory name, `(root)` or `other`. */
  dir: string;
  score: number;
}

export interface FactEndpoint {
  /** `<METHOD> <path>` */
  value: string;
  file: string;
}

export interface FactPackage {
  dir: string;
  name: string | null;
  score: number;
}

/** Deterministic facts object (AC-2); every string is already redacted. */
export interface Facts {
  ecosystem: 'js_ts' | 'other';
  packageManager: string;
  engines: Record<string, string>;
  packageName: string | null;
  scripts: Record<string, string>;
  dependencies: string[];
  workspaceGlobs: string[];
  packages: FactPackage[];
  composeServices: string[];
  makeTargets: string[];
  envNames: string[];
  topDirs: string[];
  endpoints: FactEndpoint[];
  /** Stack-only facts from pyproject / go.mod / Cargo (AC-62). */
  stack: string[];
  manifestsRead: string[];
  /** Fact id -> values, built by `buildFacts` (see `factValues`). */
  index: FactIndex;
}

/** Fact id (`file:`, `dir:`, `dep:`, `script:`, `target:`, `service:`, `endpoint:`, `edge:`, `manifest:`) -> its values. */
export type FactIndex = Map<string, string[]>;

export interface Excerpt {
  path: string;
  text: string;
  score: number;
}

export interface ShedCounts {
  excerpts: number;
  dependencies: number;
  endpoints: number;
  packages: number;
}

export interface DroppedCounts {
  paths: number;
  tasks: number;
  statements: number;
  commands: number;
  comments: number;
  explanations: number;
}

export interface GroundingContext {
  facts: Facts;
  steps: RunStep[];
  critical: Candidate[];
  reading: Candidate[];
  /** Files of the validated set (ranked files) a task may cite. */
  validFiles: Set<string>;
  nodeCount: number;
}

export interface GroundedOutput {
  statements: OnboardingStatement[];
  /** Candidate id -> explanation, per section. */
  criticalExplanations: Map<string, string>;
  readingExplanations: Map<string, string>;
  /** Run-step id -> comment. */
  comments: Map<string, string>;
  tasks: OnboardingTask[];
  diagramLabels: Map<number, string>;
  dropped: DroppedCounts;
  redactionsOutput: RedactionCounts;
}

export interface TourInput {
  facts: Facts;
  steps: RunStep[];
  critical: Candidate[];
  reading: Candidate[];
  diagram: { source: string; nodes: DiagramNode[] } | null;
  /** `null` builds the skeleton (LLM failed or not called). */
  grounded: GroundedOutput | null;
  coverageBase: Omit<OnboardingCoverage, 'llm' | 'dropped' | 'redactions'>;
  redactionsInput: RedactionCounts;
  droppedCommands: number;
  droppedPaths: number;
  /** System-diagram components (optional; stored on the architecture section). */
  components?: OnboardingComponent[];
}

/** Directed edge between two components, by `OnboardingComponent.index`. */
export interface ComponentEdge {
  from: number;
  to: number;
  label: string;
}

export interface DetectedComponents {
  components: OnboardingComponent[];
  edges: ComponentEdge[];
}

/** `onboarding` table row as the domain sees it; `dbNow` is the DB clock at read time. */
export interface OnboardingRow {
  repoId: string;
  json: unknown;
  generatedAt: Date | null;
  tourIndexSha: string | null;
  tourHeadSha: string | null;
  tourModel: string | null;
  tourTokensIn: number | null;
  tourTokensOut: number | null;
  tourCoverage: unknown;
  status: OnboardingGenerationStatus | null;
  generationId: string | null;
  requestedAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  error: OnboardingErrorCode | null;
  attemptModel: string | null;
  attemptTokensIn: number | null;
  attemptTokensOut: number | null;
  attemptCoverage: unknown;
  dbNow: Date;
}

/** Terminal write (AC-25, AC-32, AC-34); the tour group is applied by the CASE rule of D5. */
export interface FinishInput {
  status: 'succeeded' | 'failed';
  error: OnboardingErrorCode | null;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  coverage: OnboardingCoverage;
  /** Whether the LLM content passed validation (AC-25 a). */
  llmOk: boolean;
  /** `null` for `no_facts` (AC-24): no tour group at all. */
  tour: {
    json: OnboardingTour;
    indexSha: string | null;
    headSha: string | null;
  } | null;
}
