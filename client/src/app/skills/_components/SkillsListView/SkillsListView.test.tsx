import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "@/../messages/en/skills.json";
import { SkillsListView } from "./SkillsListView";

vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/hooks/skills", () => {
  const skill = (id: string) => ({
    id,
    name: id,
    description: `Use when ${id}`,
    type: "rubric",
    source: "manual",
    body: `body of ${id}`,
    enabled: true,
    version: 1,
  });
  const idle = () => ({ mutate: vi.fn(), isPending: false });
  return {
    useSkills: () => ({ data: [skill("alpha"), skill("beta")], isLoading: false, isError: false }),
    useCreateSkill: idle,
    useUpdateSkill: idle,
    useDeleteSkill: idle,
    skillVersionsQueryOptions: vi.fn(),
  };
});

afterEach(cleanup);

const renderView = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillsListView />
    </NextIntlClientProvider>,
  );
const body = () => screen.getByDisplayValue(/^body of|^edited/);

describe("SkillsListView", () => {
  it("opens the first skill, and never carries one skill's draft over to another", () => {
    renderView();
    expect(body()).toHaveValue("body of alpha");

    fireEvent.change(body(), { target: { value: "edited alpha" } });
    expect(screen.getByText("unsaved")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "beta" }));
    expect(body()).toHaveValue("body of beta");
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
  });

  it("filters the list by search", () => {
    renderView();
    fireEvent.change(screen.getByRole("textbox", { name: "Search skills…" }), { target: { value: "bet" } });
    expect(screen.queryByRole("button", { name: "alpha" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "beta" })).toBeInTheDocument();
  });
});
