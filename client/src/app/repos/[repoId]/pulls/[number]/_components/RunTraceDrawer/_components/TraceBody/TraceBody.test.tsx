import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/runs.json";
import { TraceBody } from "./TraceBody";

afterEach(cleanup);

const TRACE: RunTrace = {
  config: { agent: "Test Quality Reviewer", version: "4", provider: "openai", model: "gpt-4.1", pr: 485, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, findings: 2, grounding: "2/2 passed" },
  prompt_assembly: {
    system: "You review tests.",
    skills: "## Skills\n### test-branch-coverage",
    skills_tokens: 1234,
    skills_used: [
      { id: "s1", name: "test-branch-coverage", version: 2, tokens: 800 },
      { id: "s2", name: "test-corner-cases", version: 1, tokens: 434 },
    ],
    memory: null,
    specs: null,
    user: "Review PR #485",
  },
  tool_calls: [],
  raw_output: "{}",
  memory_pulled: [],
  specs_read: [],
  log: [],
};

function renderBody(trace: RunTrace) {
  render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <TraceBody trace={trace} findings={[]} />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByText("Prompt assembly")); // collapsed by default
}

describe("TraceBody — skills in the prompt assembly", () => {
  it("shows the skills' token cost and each skill used, in prompt order", () => {
    renderBody(TRACE);
    expect(screen.getByText("Skills (dynamic) · 1,234 tokens")).toBeInTheDocument();
    const used = screen.getByTestId("trace-skills-used");
    const rows = within(used).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "test-branch-coveragev2800 tokens",
      "test-corner-casesv1434 tokens",
    ]);
  });

  it("keeps the plain Skills block for traces written before skills_tokens existed", () => {
    const { skills_tokens: _t, skills_used: _u, ...old } = TRACE.prompt_assembly;
    renderBody({ ...TRACE, prompt_assembly: old });
    expect(screen.getByText("Skills (dynamic)")).toBeInTheDocument();
    expect(screen.queryByTestId("trace-skills-used")).not.toBeInTheDocument();
  });
});
