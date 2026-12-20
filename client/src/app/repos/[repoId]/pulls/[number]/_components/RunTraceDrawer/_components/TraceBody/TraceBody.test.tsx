import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { RunTrace } from "@devdigest/shared";
import { TraceBody } from "./TraceBody";

afterEach(cleanup);

const TRACE: RunTrace = {
  config: { agent: "Test Quality Reviewer", version: "1", provider: "openai", model: "gpt-4.1", pr: 7, source: "local" },
  stats: { duration_ms: 1000, tokens_in: 100, tokens_out: 10, cost_usd: 0.01, findings: 0, grounding: "0/0 passed" },
  prompt_assembly: {
    system: "You are a reviewer.",
    skills: "### uncovered-branches\n...\n### edge-cases\n...",
    skill_blocks: [
      { name: "uncovered-branches", version: 2, text: "a".repeat(400) },
      { name: "edge-cases", version: 1, text: "b".repeat(80) },
    ],
    memory: null,
    specs: null,
    user: "Review PR #7",
  },
  tool_calls: [],
  raw_output: "",
  memory_pulled: [],
  specs_read: [],
  log: [],
};

function openPromptAssembly() {
  fireEvent.click(screen.getByText("Prompt assembly"));
}

describe("TraceBody prompt assembly", () => {
  it("shows one block per skill with its version and token estimate", () => {
    renderWithProviders(<TraceBody trace={TRACE} findings={[]} />);
    openPromptAssembly();

    expect(screen.getByText("Skill · uncovered-branches v2 · ~100 tokens")).toBeInTheDocument();
    expect(screen.getByText("Skill · edge-cases v1 · ~20 tokens")).toBeInTheDocument();
    expect(screen.queryByText("Skills (dynamic)")).not.toBeInTheDocument();
  });

  it("falls back to the combined skills block for older traces", () => {
    const olderTrace: RunTrace = {
      ...TRACE,
      prompt_assembly: { ...TRACE.prompt_assembly, skill_blocks: null },
    };
    renderWithProviders(<TraceBody trace={olderTrace} findings={[]} />);
    openPromptAssembly();

    expect(screen.getByText("Skills (dynamic)")).toBeInTheDocument();
    expect(screen.queryByText(/^Skill · /)).not.toBeInTheDocument();
  });

  it("shows no skills block when the run used no skills", () => {
    const noSkillsTrace: RunTrace = {
      ...TRACE,
      prompt_assembly: { ...TRACE.prompt_assembly, skills: null, skill_blocks: null },
    };
    renderWithProviders(<TraceBody trace={noSkillsTrace} findings={[]} />);
    openPromptAssembly();

    expect(screen.queryByText("Skills (dynamic)")).not.toBeInTheDocument();
  });
});
