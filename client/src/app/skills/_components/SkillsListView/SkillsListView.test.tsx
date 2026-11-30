import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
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
  };
});

afterEach(cleanup);

const editorBody = () => within(screen.getByRole("dialog")).getByDisplayValue(/^body of/);
const edit = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
};

describe("SkillsListView editor", () => {
  // fireEvent reaches the page behind the dialog, like any path that switches the
  // edited skill while the editor is open.
  it("never carries one skill's draft over to another", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
        <SkillsListView />
      </NextIntlClientProvider>,
    );
    edit("alpha");
    expect(editorBody()).toHaveValue("body of alpha");
    edit("beta");
    expect(editorBody()).toHaveValue("body of beta");
  });
});
