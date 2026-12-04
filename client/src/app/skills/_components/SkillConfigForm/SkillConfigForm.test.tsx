import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "../../../../lib/toast";
import { ApiError } from "../../../../lib/api";

const createMutate = vi.fn();
const updateMutate = vi.fn();
const replace = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));
vi.mock("../../../../lib/hooks/skills", () => ({
  useCreateSkill: () => ({ mutate: createMutate, isPending: false }),
  useUpdateSkill: () => ({ mutate: updateMutate, isPending: false }),
  useDeleteSkill: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { SkillConfigForm } from "./SkillConfigForm";

afterEach(cleanup);
beforeEach(() => {
  createMutate.mockReset();
  updateMutate.mockReset();
});

const SKILL: Skill = {
  id: "sk1",
  name: "edge-cases",
  description: "Flag missing corner cases.",
  type: "rubric",
  source: "manual",
  body: "12345678",
  enabled: true,
  version: 5,
};

function renderForm(skill?: Skill) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <SkillConfigForm skill={skill} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("SkillConfigForm", () => {
  it("shows the version, file name and an approximate token count", () => {
    renderForm(SKILL);
    expect(screen.getByText("v5")).toBeInTheDocument();
    expect(screen.getByText("edge-cases.md")).toBeInTheDocument();
    expect(screen.getByText("~2 tokens")).toBeInTheDocument();
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
  });

  it("marks edits as unsaved and saves the patch", () => {
    renderForm(SKILL);
    fireEvent.change(screen.getByLabelText("Skill body"), { target: { value: "new body" } });
    expect(screen.getByText("unsaved")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Save skill"));
    expect(updateMutate).toHaveBeenCalledWith(
      { id: "sk1", patch: expect.objectContaining({ body: "new body", name: "edge-cases" }) },
      expect.anything(),
    );
  });

  it("shows a name error when the server reports a duplicate (409)", () => {
    createMutate.mockImplementation((_input, opts) => opts.onError(new ApiError("exists", 409)));
    renderForm();
    const [name, description] = screen.getAllByRole("textbox");
    fireEvent.change(name!, { target: { value: "edge-cases" } });
    fireEvent.change(description!, { target: { value: "Flag things." } });
    fireEvent.change(screen.getByLabelText("Skill body"), { target: { value: "body" } });
    fireEvent.click(screen.getByText("Create skill"));
    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "edge-cases", source: "manual" }),
      expect.anything(),
    );
    expect(screen.getByText("A skill with this name already exists.")).toBeInTheDocument();
  });

  it("rejects a non-kebab-case name before calling the API", () => {
    renderForm();
    const [name, description] = screen.getAllByRole("textbox");
    fireEvent.change(name!, { target: { value: "Bad Name" } });
    fireEvent.change(description!, { target: { value: "Flag things." } });
    fireEvent.change(screen.getByLabelText("Skill body"), { target: { value: "body" } });
    fireEvent.click(screen.getByText("Create skill"));
    expect(createMutate).not.toHaveBeenCalled();
    expect(screen.getByText(/lowercase letters/)).toBeInTheDocument();
  });
});
