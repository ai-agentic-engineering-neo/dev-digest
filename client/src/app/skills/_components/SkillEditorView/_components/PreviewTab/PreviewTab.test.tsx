import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/skills.json";
import { PreviewTab } from "./PreviewTab";

const useSkillStats = vi.fn();
vi.mock("@/lib/hooks/skills", () => ({ useSkillStats: (id: string) => useSkillStats(id) }));

const SKILL: Skill = {
  id: "s1", name: "edge-cases", description: "Use when…", type: "rubric", source: "manual",
  body: "# Edge cases\n\n- zero", enabled: true, version: 1,
};

afterEach(() => {
  cleanup();
  useSkillStats.mockReset();
});

const renderTab = (skill: Skill = SKILL) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <PreviewTab skill={skill} />
    </NextIntlClientProvider>,
  );

describe("PreviewTab", () => {
  it("renders the markdown and the exact prompt block with its token cost", () => {
    useSkillStats.mockReturnValue({
      data: { prompt_block: "### edge-cases\n\n_Use when…_\n\n# Edge cases", tokens: 1234 },
      isLoading: false,
      isError: false,
    });
    renderTab();
    expect(screen.getByRole("heading", { name: "Edge cases" })).toBeInTheDocument();
    expect(screen.getByTestId("skill-prompt-block")).toHaveTextContent("### edge-cases");
    expect(screen.getByText("+1.2K tokens per prompt")).toBeInTheDocument();
    expect(screen.queryByText(messages.previewTab.disabledNotice)).not.toBeInTheDocument();
  });

  it("warns that a disabled skill reaches no agent", () => {
    useSkillStats.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    renderTab({ ...SKILL, enabled: false });
    expect(screen.getByText(messages.previewTab.disabledNotice)).toBeInTheDocument();
  });
});
