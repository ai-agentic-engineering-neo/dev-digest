import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/skills.json";
import { SkillForm } from "./SkillForm";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));

const createMutate = vi.fn();
const updateMutate = vi.fn();
vi.mock("@/lib/hooks/skills", () => ({
  useCreateSkill: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateSkill: () => ({ mutateAsync: updateMutate, isPending: false }),
}));

const SKILL: Skill = {
  id: "s1",
  name: "edge-cases",
  description: "Use when logic has limits.",
  type: "rubric",
  source: "manual",
  body: "# Edge cases",
  enabled: true,
  version: 2,
};

function renderForm(skill?: Skill) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillForm skill={skill} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  replace.mockReset();
  createMutate.mockReset();
  updateMutate.mockReset();
});
afterEach(cleanup);

describe("SkillForm", () => {
  it("shows the directive hint under the description", () => {
    renderForm();
    expect(screen.getByText(messages.editor.descriptionHint)).toBeInTheDocument();
  });

  it("refuses to create an incomplete skill", async () => {
    renderForm();
    fireEvent.click(screen.getAllByRole("button", { name: /Create skill/ })[0]!);
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.editor.required);
    expect(createMutate).not.toHaveBeenCalled();
  });

  it("creates a manual skill and navigates to it", async () => {
    createMutate.mockResolvedValue({ ...SKILL, id: "new-id" });
    renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " my-rule " } });
    fireEvent.change(screen.getByPlaceholderText(messages.editor.descriptionPlaceholder), {
      target: { value: "Use when X." },
    });
    fireEvent.change(screen.getByPlaceholderText((_, el) => el?.getAttribute("placeholder") === messages.editor.bodyPlaceholder), { target: { value: "# Rule" } });
    fireEvent.click(screen.getAllByRole("button", { name: /Create skill/ })[0]!);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/skills/new-id"));
    expect(createMutate).toHaveBeenCalledWith({
      name: "my-rule",
      description: "Use when X.",
      type: "custom",
      body: "# Rule",
      enabled: true,
      source: "manual",
    });
  });

  it("saves only the changed fields and announces the next version", async () => {
    updateMutate.mockResolvedValue({ ...SKILL, version: 3 });
    renderForm(SKILL);
    const saves = screen.getAllByRole("button", { name: /Save/ });
    expect(saves).toHaveLength(2); // sticky header + under the body
    saves.forEach((b) => expect(b).toBeDisabled());
    expect(screen.getByTestId("skill-save-status")).toHaveTextContent(messages.editor.noChanges);
    fireEvent.change(screen.getByDisplayValue("# Edge cases"), { target: { value: "# Edge cases v2" } });
    expect(screen.getByText(/creates version 3/)).toBeInTheDocument();
    expect(screen.getByTestId("skill-save-status")).toHaveTextContent("saving creates v3");
    screen.getAllByRole("button", { name: /Save/ }).forEach((b) => expect(b).toBeEnabled());
    fireEvent.click(screen.getAllByRole("button", { name: /Save/ })[1]!);
    await waitFor(() => expect(updateMutate).toHaveBeenCalledWith({ id: "s1", patch: { body: "# Edge cases v2" } }));
  });

});
