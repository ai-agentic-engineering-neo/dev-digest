import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";

const push = vi.fn();
const updateMutate = vi.fn();
const deleteMutate = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock("@/lib/hooks/skills", () => ({
  useUpdateSkill: () => ({ mutate: updateMutate, isPending: false }),
  useDeleteSkill: () => ({ mutate: deleteMutate, isPending: false }),
}));

import { SkillPreviewDrawer } from "./SkillPreviewDrawer";

afterEach(cleanup);
beforeEach(() => {
  push.mockReset();
  updateMutate.mockReset();
  deleteMutate.mockReset();
});

const SKILL: Skill = {
  id: "s1",
  name: "test-edge-cases",
  description: "Use when logic has limits.",
  type: "rubric",
  source: "manual",
  body: "# Edge cases\n\nCheck **boundaries**.",
  enabled: true,
  version: 3,
};

function renderDrawer(skill: Skill = SKILL) {
  const onClose = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillPreviewDrawer skill={skill} onClose={onClose} />
    </NextIntlClientProvider>,
  );
  return { onClose };
}

describe("SkillPreviewDrawer", () => {
  it("shows meta, description and the rendered body", () => {
    renderDrawer();
    expect(screen.getByText("test-edge-cases")).toBeInTheDocument();
    expect(screen.getByText("v3")).toBeInTheDocument();
    expect(screen.getByText("Use when logic has limits.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Edge cases" })).toBeInTheDocument();
    expect(screen.queryByText(/Imported skill/)).not.toBeInTheDocument();
  });

  it("shows the trust notice for an imported skill", () => {
    renderDrawer({ ...SKILL, source: "imported_file" });
    expect(screen.getByText(/Imported skill/)).toBeInTheDocument();
  });

  it("Edit navigates to the editor", () => {
    renderDrawer();
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    expect(push).toHaveBeenCalledWith("/skills/s1");
  });

  it("toggle updates enabled", () => {
    renderDrawer();
    fireEvent.click(screen.getByText("Enabled").parentElement!.querySelector("button")!);
    expect(updateMutate).toHaveBeenCalledWith({ id: "s1", patch: { enabled: false } });
  });

  it("Delete asks for confirmation, then deletes and closes", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { onClose } = renderDrawer();
    const btn = screen.getByRole("button", { name: /Delete/ });
    fireEvent.click(btn);
    expect(deleteMutate).not.toHaveBeenCalled();
    fireEvent.click(btn);
    expect(deleteMutate).toHaveBeenCalledWith("s1", expect.objectContaining({ onSuccess: onClose }));
    confirm.mockRestore();
  });
});
