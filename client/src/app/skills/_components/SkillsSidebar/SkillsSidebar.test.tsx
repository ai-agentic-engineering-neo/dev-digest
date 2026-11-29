import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { SkillsSidebar } from "./SkillsSidebar";

const push = vi.fn();
const updateMutate = vi.fn();
const deleteMutate = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock("../ImportSkillModal", () => ({ ImportSkillModal: () => <div>import-modal</div> }));

const mk = (id: string, over: Partial<Skill> = {}): Skill => ({
  id, name: id, description: `desc ${id}`, type: "rubric", source: "manual", body: "b", enabled: true, version: 1, ...over,
});
const SKILLS = [mk("edge-cases"), mk("flaky", { source: "imported_file", enabled: false })];

vi.mock("@/lib/hooks/skills", () => ({
  useSkills: () => ({ data: SKILLS, isLoading: false, isError: false }),
  useUpdateSkill: () => ({ mutate: updateMutate }),
  useDeleteSkill: () => ({ mutate: deleteMutate }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderSidebar = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillsSidebar activeId="edge-cases" tab="versions" />
    </NextIntlClientProvider>,
  );

describe("SkillsSidebar", () => {
  it("lists skills, marks the active one and flags imported disabled skills", () => {
    renderSidebar();
    expect(screen.getByRole("button", { name: "edge-cases" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText(messages.card.needsVetting)).toBeInTheDocument();
  });

  it("opens a skill keeping the current tab", () => {
    renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "flaky" }));
    expect(push).toHaveBeenCalledWith("/skills/flaky?tab=versions");
  });

  it("filters by search", () => {
    renderSidebar();
    fireEvent.change(screen.getByLabelText(messages.page.searchPlaceholder), { target: { value: "flak" } });
    expect(screen.queryByRole("button", { name: "edge-cases" })).not.toBeInTheDocument();
  });

  it("deletes only after confirm", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderSidebar();
    const del = screen.getByRole("button", { name: "Delete flaky" });
    fireEvent.click(del);
    expect(deleteMutate).not.toHaveBeenCalled();
    fireEvent.click(del);
    expect(deleteMutate).toHaveBeenCalledWith("flaky", expect.any(Object));
    confirm.mockRestore();
  });
});
