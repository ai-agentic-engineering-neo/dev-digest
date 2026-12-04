import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import shell from "../../../../../messages/en/shell.json";
import { ToastProvider } from "../../../../lib/toast";

const push = vi.fn();
const deleteMutate = vi.fn();
const SKILLS: Skill[] = [
  { id: "a", name: "secret-leakage-gate", description: "Flag leaked keys.", type: "security", source: "manual", body: "x", enabled: true, version: 1 },
  { id: "b", name: "over-mocking", description: "Flag mock-heavy tests.", type: "convention", source: "manual", body: "y", enabled: true, version: 1 },
];

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock("../../../../components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../../../lib/hooks/skills", () => ({
  useSkills: () => ({ data: SKILLS, isLoading: false, isError: false, refetch: vi.fn() }),
  useUpdateSkill: () => ({ mutate: vi.fn() }),
  useDeleteSkill: () => ({ mutate: deleteMutate }),
  usePreviewSkillImport: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateSkill: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { SkillsIndexView } from "./SkillsIndexView";

afterEach(cleanup);

function renderView() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages, shell }}>
      <ToastProvider>
        <SkillsIndexView />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("/skills grid", () => {
  it("lists every skill as a card and filters by search", () => {
    renderView();
    expect(screen.getByText("secret-leakage-gate")).toBeInTheDocument();
    expect(screen.getByText("over-mocking")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search skills…"), { target: { value: "mock" } });
    expect(screen.queryByText("secret-leakage-gate")).not.toBeInTheDocument();
  });

  it("opens a skill on click and deletes after confirmation", () => {
    renderView();
    fireEvent.click(screen.getByText("over-mocking"));
    expect(push).toHaveBeenCalledWith("/skills/b");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByLabelText("Delete secret-leakage-gate"));
    expect(deleteMutate).toHaveBeenCalledWith("a", expect.anything());
  });
});
