// Compile-time drift check between the shared API contracts (server/src/vendor/shared, Zod 3) and the local
// boundary schemas (src/api/schemas.ts, Zod 4). Type-checked by `tsc -p tsconfig.drift.json` (npm run typecheck);
// at runtime vitest only sees no-op assertions.
//
// Direction: Shared.X (what the API serializes) must be assignable to z.input<LocalX> (what the adapter accepts).
// Renaming or removing a field the adapter requires, changing its type, making it nullable, or adding an enum value
// in the shared contract makes Shared.X no longer assignable, so typecheck fails. New fields in the contract pass:
// the local schemas strip unknown keys.
import { describe, expectTypeOf, it } from 'vitest';
import type { z } from 'zod/v4';
import type * as Shared from '@devdigest/shared';
import type * as Local from '../src/api/schemas.js';

type In<S extends z.ZodType> = z.input<S>;

describe('shared contracts still satisfy the local boundary schemas', () => {
  it('platform', () => {
    expectTypeOf<Shared.Repo>().toMatchTypeOf<In<typeof Local.Repo>>();
    expectTypeOf<Shared.Repo[]>().toMatchTypeOf<In<typeof Local.RepoList>>();
    expectTypeOf<Shared.PullRef>().toMatchTypeOf<In<typeof Local.PullRef>>();
    expectTypeOf<Shared.ApiErrorBody>().toMatchTypeOf<In<typeof Local.ApiErrorBody>>();
  });

  it('knowledge', () => {
    expectTypeOf<Shared.Agent>().toMatchTypeOf<In<typeof Local.Agent>>();
    expectTypeOf<Shared.Agent[]>().toMatchTypeOf<In<typeof Local.AgentList>>();
    expectTypeOf<Shared.ConventionCandidate>().toMatchTypeOf<In<typeof Local.ConventionCandidate>>();
    expectTypeOf<Shared.ConventionList>().toMatchTypeOf<In<typeof Local.ConventionList>>();
  });

  it('reviews and runs', () => {
    expectTypeOf<Shared.ReviewRunTarget>().toMatchTypeOf<In<typeof Local.ReviewRunTarget>>();
    expectTypeOf<Shared.ReviewRunResponse>().toMatchTypeOf<In<typeof Local.ReviewRunResponse>>();
    expectTypeOf<Shared.RunSummary>().toMatchTypeOf<In<typeof Local.RunSummary>>();
    expectTypeOf<Shared.RunSummary[]>().toMatchTypeOf<In<typeof Local.RunSummaryList>>();
    expectTypeOf<Shared.FindingRecord>().toMatchTypeOf<In<typeof Local.FindingRecord>>();
    expectTypeOf<Shared.ReviewRecord>().toMatchTypeOf<In<typeof Local.ReviewRecord>>();
    expectTypeOf<Shared.ReviewRecord[]>().toMatchTypeOf<In<typeof Local.ReviewRecordList>>();
  });

  it('enums', () => {
    expectTypeOf<Shared.Severity>().toMatchTypeOf<In<typeof Local.Severity>>();
    expectTypeOf<Shared.FindingCategory>().toMatchTypeOf<In<typeof Local.FindingCategory>>();
    expectTypeOf<Shared.Verdict>().toMatchTypeOf<In<typeof Local.Verdict>>();
    expectTypeOf<Shared.ConventionStatus>().toMatchTypeOf<In<typeof Local.ConventionStatus>>();
  });
});

// Guards the check itself: if path mapping broke and the shared types became `any`, every assertion above would
// pass vacuously. The @ts-expect-error lines fail typecheck when the drift they simulate is no longer detected.
describe('the drift check detects drift', () => {
  it('shared types resolve', () => {
    expectTypeOf<Shared.Repo>().not.toBeAny();
    expectTypeOf<Shared.ReviewRecord>().not.toBeAny();
    expectTypeOf<Shared.RunSummary>().not.toBeAny();
  });

  it('a renamed, retyped or widened field fails', () => {
    type RenamedFullName = Omit<Shared.Repo, 'full_name'> & { fullName: string };
    type RetypedLine = Omit<Shared.FindingRecord, 'start_line'> & { start_line: string };
    type NullableSummaryId = Omit<Shared.RunSummary, 'run_id'> & { run_id: string | null };
    type WiderSeverity = Shared.Severity | 'INFO';
    // @ts-expect-error full_name renamed in the contract
    expectTypeOf<RenamedFullName>().toMatchTypeOf<In<typeof Local.Repo>>();
    // @ts-expect-error start_line changed type
    expectTypeOf<RetypedLine>().toMatchTypeOf<In<typeof Local.FindingRecord>>();
    // @ts-expect-error run_id became nullable
    expectTypeOf<NullableSummaryId>().toMatchTypeOf<In<typeof Local.RunSummary>>();
    // @ts-expect-error new severity value
    expectTypeOf<WiderSeverity>().toMatchTypeOf<In<typeof Local.Severity>>();
  });
});
