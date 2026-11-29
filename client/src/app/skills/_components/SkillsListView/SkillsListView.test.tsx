import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";

const push = vi.fn();
const replace = vi.fn();
let search = new URLSearchParams();
const updateMutate = vi.fn();
const skillsState: { data?: Skill[]; isLoading: boolean; isError: boolean; refetch: () => void } = {
  data: [],
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => search,
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/hooks/skills", () => ({
  useSkills: () => skillsState,
  useUpdateSkill: () => ({ mutate: updateMutate, isPending: false }),
  useDeleteSkill: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("../ImportSkillModal", () => ({
  ImportSkillModal: () => <div data-testid="import-modal" />,
}));

import { SkillsListView } from "./SkillsListView";

const mk = (id: string, name: string, extra: Partial<Skill> = {}): Skill => ({
  id,
  name,
  description: `About ${name}`,
  type: "rubric",
  source: "manual",
  body: `# ${name}`,
  enabled: true,
  version: 1,
  ...extra,
});

function renderView() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillsListView />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);
beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  updateMutate.mockReset();
  search = new URLSearchParams();
  Object.assign(skillsState, { data: [], isLoading: false, isError: false });
});

describe("SkillsListView", () => {
  it("shows the empty state, whose CTA goes to the create page", () => {
    renderView();
    expect(screen.getByText("No skills yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Create a skill/ }));
    expect(push).toHaveBeenCalledWith("/skills/new");
  });

  it("shows the error state", () => {
    skillsState.isError = true;
    renderView();
    expect(screen.getByText("Could not load skills.")).toBeInTheDocument();
  });

  it("renders a card per skill and filters by search", () => {
    skillsState.data = [mk("s1", "test-edge-cases"), mk("s2", "no-then-chains")];
    renderView();
    expect(screen.getByText("test-edge-cases")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search skills…"), { target: { value: "then" } });
    expect(screen.queryByText("test-edge-cases")).not.toBeInTheDocument();
    expect(screen.getByText("no-then-chains")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search skills…"), { target: { value: "zzz" } });
    expect(screen.getByText(/No skills match/)).toBeInTheDocument();
  });

  it("clicking a card puts it in ?skill=, and ?skill= opens the drawer", () => {
    skillsState.data = [mk("s1", "test-edge-cases")];
    const { unmount } = renderView();
    fireEvent.click(screen.getByRole("button", { name: "test-edge-cases" }));
    expect(replace).toHaveBeenCalledWith("/skills?skill=s1");
    unmount();
    search = new URLSearchParams("skill=s1");
    renderView();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("About test-edge-cases")).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "test-edge-cases" })).toBeInTheDocument();
  });

  it("toggling a card updates enabled", () => {
    skillsState.data = [mk("s1", "test-edge-cases")];
    renderView();
    fireEvent.click(screen.getByLabelText("Enable test-edge-cases").querySelector("button")!);
    expect(updateMutate).toHaveBeenCalledWith({ id: "s1", patch: { enabled: false } });
  });

  it("Add skill menu: create navigates, import opens the modal", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /Add skill/ }));
    fireEvent.click(screen.getByText("Import file or archive"));
    expect(screen.getByTestId("import-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add skill/ }));
    fireEvent.click(screen.getByText("Create from scratch"));
    expect(push).toHaveBeenCalledWith("/skills/new");
  });
});
