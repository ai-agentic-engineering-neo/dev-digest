import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/skills.json";
import { ToastProvider } from "../../../../../../lib/toast";

const BODIES: Record<number, string> = {
  1: "# Rule\n- check nulls",
  2: "# Rule\n- check nulls\n- check empty arrays",
};

const updateMutate = vi.fn();
vi.mock("../../../../../../lib/hooks/skills", () => ({
  useSkillVersions: () => ({
    data: [
      { skill_id: "sk1", version: 1, created_at: "2026-12-01T10:00:00Z" },
      { skill_id: "sk1", version: 2, created_at: "2026-12-02T10:00:00Z" },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useSkillVersion: (_id: string, v: number | null) => ({
    data: v == null ? undefined : { skill_id: "sk1", version: v, created_at: "", body: BODIES[v] },
    isLoading: false,
  }),
  useUpdateSkill: () => ({ mutate: updateMutate, isPending: false }),
}));

import { VersionsTab } from "./VersionsTab";
import { diffLines, diffStats } from "./helpers";

afterEach(cleanup);
beforeEach(() => updateMutate.mockReset());

const SKILL = { id: "sk1", name: "edge-cases", version: 2 } as Skill;

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <VersionsTab skill={SKILL} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("VersionsTab", () => {
  it("opens on the newest version and shows what changed since the previous one", () => {
    renderTab();
    expect(screen.getByText("v1 → v2")).toBeInTheDocument();
    expect(screen.getByText("+1 added")).toBeInTheDocument();
    const added = document.querySelector('[data-kind="add"]');
    expect(added?.textContent).toContain("- check empty arrays");
    expect(screen.queryByText("Restore this version")).not.toBeInTheDocument();
  });

  it("shows full content and restores an older body as a new version", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: /^v1/ }));
    expect(screen.getByText(/first version/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Content" }));
    expect(screen.getByText("check nulls")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Restore this version"));
    expect(updateMutate).toHaveBeenCalledWith({ id: "sk1", patch: { body: BODIES[1] } }, expect.anything());
  });
});

describe("diffLines", () => {
  it("marks removed, added and unchanged lines with line numbers", () => {
    const lines = diffLines("a\nb\nc", "a\nB\nc\nd");
    expect(lines).toEqual([
      { kind: "same", text: "a", oldNo: 1, newNo: 1 },
      { kind: "del", text: "b", oldNo: 2 },
      { kind: "add", text: "B", newNo: 2 },
      { kind: "same", text: "c", oldNo: 3, newNo: 3 },
      { kind: "add", text: "d", newNo: 4 },
    ]);
    expect(diffStats(lines)).toEqual({ added: 2, removed: 1 });
  });

  it("reports no changes for identical text", () => {
    expect(diffStats(diffLines("x\ny", "x\ny"))).toEqual({ added: 0, removed: 0 });
  });
});
