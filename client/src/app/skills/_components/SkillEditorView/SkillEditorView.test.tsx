import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";
import { ApiError } from "@/lib/api";
import { SkillEditorView } from "./SkillEditorView";

const replace = vi.fn();
let searchString = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(searchString),
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../SkillsSidebar", () => ({
  SkillsSidebar: ({ activeId, tab }: { activeId: string | null; tab: string }) => (
    <aside data-testid="sidebar">{`${activeId ?? "none"}:${tab}`}</aside>
  ),
}));
vi.mock("./_components/PreviewTab", () => ({ PreviewTab: () => <div>preview-tab</div> }));
vi.mock("./_components/VersionsTab", () => ({ VersionsTab: () => <div>versions-tab</div> }));
vi.mock("./_components/StatsTab", () => ({ StatsTab: () => <div>stats-tab</div> }));

const useSkill = vi.fn();
vi.mock("@/lib/hooks/skills", () => ({
  useSkill: (id: string | null) => useSkill(id),
  useCreateSkill: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateSkill: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const SKILL = {
  id: "s1",
  name: "edge-cases",
  description: "Use when…",
  type: "rubric",
  source: "manual",
  body: "# Edge",
  enabled: true,
  version: 2,
};

afterEach(() => {
  cleanup();
  useSkill.mockReset();
  replace.mockReset();
  searchString = "";
});

function renderView(id: string) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillEditorView id={id} />
    </NextIntlClientProvider>,
  );
}

describe("SkillEditorView", () => {
  it("opens a blank draft for /skills/new without fetching, next to the sidebar", () => {
    useSkill.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    renderView("new");
    expect(useSkill).toHaveBeenCalledWith(null);
    expect(screen.getByRole("heading", { name: messages.editor.titleNew })).toBeInTheDocument();
    expect(screen.getByTestId("sidebar")).toHaveTextContent("none:config");
    expect(screen.queryByRole("button", { name: /Versions/ })).not.toBeInTheDocument();
  });

  it("shows a skeleton while loading", () => {
    useSkill.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    renderView("s1");
    expect(screen.getByTestId("skill-editor-loading")).toBeInTheDocument();
  });

  it("shows not-found for a 404", () => {
    useSkill.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new ApiError("gone", 404) });
    renderView("s1");
    expect(screen.getByText(messages.editor.notFoundTitle)).toBeInTheDocument();
  });

  it("renders the skill header, the four tabs and Config by default", () => {
    useSkill.mockReturnValue({ data: SKILL, isLoading: false, isError: false });
    renderView("s1");
    expect(screen.getByRole("heading", { level: 1, name: "edge-cases" })).toBeInTheDocument();
    expect(screen.getByText("v2")).toBeInTheDocument();
    for (const label of ["Config", "Preview", "Versions", "Stats"]) {
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeInTheDocument();
    }
    expect(screen.getByRole("heading", { name: messages.editor.configTitle })).toBeInTheDocument();
    expect(screen.getByTestId("sidebar")).toHaveTextContent("s1:config");
  });

  it("renders the tab from ?tab= and writes tab changes to the URL", () => {
    useSkill.mockReturnValue({ data: SKILL, isLoading: false, isError: false });
    searchString = "tab=stats";
    renderView("s1");
    expect(screen.getByText("stats-tab")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Versions/ }));
    expect(replace).toHaveBeenCalledWith("/skills/s1?tab=versions");
  });

  it("falls back to Config for an unknown ?tab=", () => {
    useSkill.mockReturnValue({ data: SKILL, isLoading: false, isError: false });
    searchString = "tab=bogus";
    renderView("s1");
    expect(screen.getByRole("heading", { name: messages.editor.configTitle })).toBeInTheDocument();
  });
});
