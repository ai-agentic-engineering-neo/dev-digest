import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/skills.json";
import { VersionsTab } from "./VersionsTab";

const mutate = vi.fn();
const useSkillVersions = vi.fn();
vi.mock("@/lib/hooks/skills", () => ({
  useSkillVersions: (id: string) => useSkillVersions(id),
  useUpdateSkill: () => ({ mutate, isPending: false }),
}));
vi.mock("@/lib/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const SKILL: Skill = {
  id: "s1", name: "edge", description: "d", type: "rubric", source: "manual", body: "a\nB", enabled: true, version: 2,
};
const VERSIONS = [
  { skill_id: "s1", version: 2, body: "a\nB", created_at: "2026-11-29T10:00:00Z" },
  { skill_id: "s1", version: 1, body: "a\nb", created_at: "2026-11-28T10:00:00Z" },
];

afterEach(() => {
  cleanup();
  mutate.mockReset();
});

const renderTab = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <VersionsTab skill={SKILL} />
    </NextIntlClientProvider>,
  );

describe("VersionsTab", () => {
  it("lists versions newest first and diffs the current one against the previous", () => {
    useSkillVersions.mockReturnValue({ data: VERSIONS, isLoading: false, isError: false });
    renderTab();
    expect(screen.getByText("Changes from v1 to v2")).toBeInTheDocument();
    const body = screen.getByTestId("skill-version-body");
    expect(body.querySelector('[data-kind="del"]')).toHaveTextContent("b");
    expect(body.querySelector('[data-kind="add"]')).toHaveTextContent("B");
    // the current body can't be "restored"
    expect(screen.getByRole("button", { name: messages.versionsTab.restore })).toBeDisabled();
  });

  it("restores an older body as a new version", () => {
    useSkillVersions.mockReturnValue({ data: VERSIONS, isLoading: false, isError: false });
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: /^v1/ }));
    expect(screen.getByText(messages.versionsTab.first)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: messages.versionsTab.restore }));
    expect(mutate).toHaveBeenCalledWith({ id: "s1", patch: { body: "a\nb" } }, expect.any(Object));
  });
});
