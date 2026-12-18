import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { BriefFileRef, BriefRisk, BriefFocusItem, BriefSource, PrBriefState, PrRiskBrief } from "@devdigest/shared";

const ref = (over: Record<string, unknown> = {}) => ({
  path: "src/a.ts",
  start_line: 3,
  end_line: 5,
  location: "diff",
  sha: "abc1234",
  ...over,
});

const risk = (over: Record<string, unknown> = {}) => ({
  title: "Auth change",
  severity: "high",
  kind: "auth",
  basis: "finding",
  explanation: null,
  refs: [ref()],
  evidence: ["finding:f1"],
  ...over,
});

const coverage = () => ({
  llm: "ok",
  error: null,
  input_tokens_estimated: 100,
  shed: { project_context: 0, description: 0, issues: 0, callers: 0, symbols: 0, files: 0, hunks: 0, findings: 0 },
  dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
  adjusted: { severity: 0 },
  trimmed: { refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 },
  files_without_patch: 0,
  redactions: { input: {}, output: {} },
});

const brief = (over: Record<string, unknown> = {}) => ({
  schema_version: 1,
  head_sha: "abc1234",
  files_head_sha: "abc1234",
  summary: "Moves auth to a new module",
  risks: [risk()],
  review_focus: [{ ref: ref(), reason: null, basis: "core_change" }],
  sources: [{ kind: "diff", status: "used", reason: null }],
  coverage: coverage(),
  generated_at: "2026-01-01T00:00:00Z",
  provider: "openai",
  model: "m",
  tokens_in: 10,
  tokens_out: 5,
  cost_usd: 0.01,
  ...over,
});

describe("client brief contract (AC-37)", () => {
  it("AC-37 accepts a full PrRiskBrief and a PrBriefState wrapping it", () => {
    expect(PrRiskBrief.safeParse(brief()).success).toBe(true);
    const state = {
      brief: brief(),
      latest_generation: {
        generation_id: "g1",
        status: "succeeded",
        error: null,
        requested_at: "2026-01-01T00:00:00Z",
        started_at: null,
        finished_at: null,
      },
      stale: false,
      stale_reasons: [],
      pr_head_sha: "abc1234",
    };
    expect(PrBriefState.safeParse(state).success).toBe(true);
    expect(PrBriefState.safeParse({ ...state, brief: null, latest_generation: null }).success).toBe(true);
  });

  it("AC-37 keeps nullable fields required: a missing nullable key is rejected", () => {
    const { summary: _summary, ...withoutSummary } = brief();
    expect(PrRiskBrief.safeParse(withoutSummary).success).toBe(false);
    const { sha: _sha, ...refWithoutSha } = ref();
    expect(BriefFileRef.safeParse(refWithoutSha).success).toBe(false);
    expect(BriefRisk.safeParse(risk({ explanation: undefined })).success).toBe(false);
  });

  it("AC-37 restricts basis values on risks and focus items", () => {
    for (const basis of ["finding", "inferred", "signal"]) expect(BriefRisk.safeParse(risk({ basis })).success).toBe(true);
    expect(BriefRisk.safeParse(risk({ basis: "model" })).success).toBe(false);
    for (const basis of ["model", "finding", "core_change"]) {
      expect(BriefFocusItem.safeParse({ ref: ref(), reason: null, basis }).success).toBe(true);
    }
    expect(BriefFocusItem.safeParse({ ref: ref(), reason: null, basis: "inferred" }).success).toBe(false);
  });

  it("AC-37 enforces caps: at most 6 risks, 8 focus items, 1..3 refs per risk", () => {
    expect(PrRiskBrief.safeParse(brief({ risks: Array.from({ length: 7 }, () => risk()) })).success).toBe(false);
    const focus = { ref: ref(), reason: null, basis: "model" };
    expect(PrRiskBrief.safeParse(brief({ review_focus: Array.from({ length: 9 }, () => focus) })).success).toBe(false);
    expect(BriefRisk.safeParse(risk({ refs: [] })).success).toBe(false);
    expect(BriefRisk.safeParse(risk({ refs: [ref(), ref(), ref(), ref()] })).success).toBe(false);
  });

  it("AC-37 rejects an unknown source kind and an unknown file-ref location", () => {
    expect(BriefSource.safeParse({ kind: "wiki", status: "used", reason: null }).success).toBe(false);
    expect(BriefFileRef.safeParse(ref({ location: "elsewhere" })).success).toBe(false);
  });

  it("AC-37 the client contract copy is byte-identical to the server copy", () => {
    const rel = path.join("src", "vendor", "shared", "contracts", "brief.ts");
    const client = fs.readFileSync(path.resolve(process.cwd(), rel));
    const server = fs.readFileSync(path.resolve(process.cwd(), "..", "server", rel));
    expect(client.equals(server)).toBe(true);
  });
});
