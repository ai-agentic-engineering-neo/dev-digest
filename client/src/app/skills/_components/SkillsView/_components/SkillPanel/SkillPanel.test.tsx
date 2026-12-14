import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SkillListItem } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/skills.json";

vi.mock("./_components/ConfigTab", () => ({ ConfigTab: () => <div>config-body</div> }));
vi.mock("./_components/ContextTab", () => ({ ContextTab: () => null }));
vi.mock("./_components/PreviewTab", () => ({ PreviewTab: () => null }));
vi.mock("./_components/EvalsTab", () => ({ EvalsTab: () => null }));
vi.mock("./_components/VersioningTab", () => ({ VersioningTab: () => null }));

import { SkillPanel } from "./SkillPanel";

afterEach(cleanup);

describe("SkillPanel tabs", () => {
  it("shows Config, Context, Preview, Evals, Versioning in that order, with no Stats tab", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
        <SkillPanel skill={{ id: "s1", name: "sk" } as SkillListItem} onClose={() => {}} />
      </NextIntlClientProvider>,
    );
    const labels = screen.getAllByRole("button").map((b) => b.textContent?.trim());
    // order of the tab buttons within all buttons
    const idx = ["Config", "Context", "Preview", "Evals", "Versioning"].map((l) => labels.indexOf(l));
    expect(idx.every((i) => i >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    // no Stats tab and no header run button
    expect(labels).not.toContain("Stats");
    expect(labels).not.toContain("Run on evals");
  });
});
