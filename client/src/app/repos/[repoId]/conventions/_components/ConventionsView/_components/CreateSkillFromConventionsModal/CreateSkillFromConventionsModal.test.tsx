import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import conventionsMessages from "../../../../../../../../../messages/en/conventions.json";
import skillsMessages from "../../../../../../../../../messages/en/skills.json";
import { ApiError } from "@/lib/api";
import { buildSkillDraft } from "../../helpers";

const createMutate = vi.fn();
vi.mock("@/lib/hooks/skills", () => ({
  useCreateSkill: () => ({ mutate: createMutate, isPending: false }),
}));

const toastSuccess = vi.fn();
vi.mock("@/lib/toast", () => ({
  useToast: () => ({ success: toastSuccess, error: vi.fn(), info: vi.fn(), toast: vi.fn() }),
}));

import { CreateSkillFromConventionsModal } from "./CreateSkillFromConventionsModal";

afterEach(() => {
  cleanup();
  createMutate.mockReset();
  toastSuccess.mockReset();
});

function candidate(o: Partial<ConventionCandidate> = {}): ConventionCandidate {
  return {
    id: "c1",
    rule: "Error messages must start with a capital letter",
    category: "error-handling",
    evidence_path: "src/lib/api.ts",
    evidence_start_line: 10,
    evidence_end_line: 20,
    evidence_snippet: "throw new Error('boom')",
    confidence: 0.9,
    status: "accepted",
    ...o,
  };
}

function renderModal(accepted: ConventionCandidate[], onClose = vi.fn()) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ conventions: conventionsMessages, skills: skillsMessages }}>
      <CreateSkillFromConventionsModal repoName="my-org/my-repo" accepted={accepted} onClose={onClose} />
    </NextIntlClientProvider>,
  );
}

describe("CreateSkillFromConventionsModal", () => {
  it("prefills name/description/body from buildSkillDraft", () => {
    const accepted = [candidate()];
    const { draft } = buildSkillDraft("my-org/my-repo", accepted);
    const { container } = renderModal(accepted);
    expect(screen.getByDisplayValue(draft.name)).toBeInTheDocument();
    expect(screen.getByDisplayValue(draft.description)).toBeInTheDocument();
    // getByDisplayValue normalizes whitespace (collapses newlines), so the
    // multi-line markdown body is checked directly on the textarea element.
    const body = container.querySelector("textarea");
    expect(body).not.toBeNull();
    expect(body!.value).toBe(draft.body);
  });

  it("editing a field marks the body as unsaved", () => {
    renderModal([candidate()]);
    expect(screen.queryByText("unsaved")).toBeNull();
    const nameField = screen.getByLabelText("Name");
    fireEvent.change(nameField, { target: { value: "a-different-name" } });
    expect(screen.getByText("unsaved")).toBeInTheDocument();
  });

  it("submit payload includes source: extracted and the expected evidence_files", () => {
    const accepted = [
      candidate({ id: "1", evidence_path: "src/a.ts", evidence_start_line: 1, evidence_end_line: 2 }),
      candidate({ id: "2", evidence_path: "src/b.ts", evidence_start_line: 5, evidence_end_line: 9 }),
    ];
    renderModal(accepted);
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));

    expect(createMutate).toHaveBeenCalledTimes(1);
    const payload = createMutate.mock.calls[0]![0];
    expect(payload.source).toBe("extracted");
    expect(payload.evidence_files).toEqual(["src/a.ts:1-2", "src/b.ts:5-9"]);
    expect(payload.enabled).toBe(true);
  });

  it("shows a success toast with a link and closes on success", () => {
    const onClose = vi.fn();
    createMutate.mockImplementation((_body, opts) => {
      opts?.onSuccess?.({ id: "new-skill-id", name: "x", description: "", type: "convention", body: "b", source: "extracted", enabled: true, version: 1 });
    });
    renderModal([candidate()], onClose);
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    expect(toastSuccess).toHaveBeenCalledWith("Skill created", { label: "View skill", href: "/skills/new-skill-id" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Cancel closes without submitting", () => {
    const onClose = vi.fn();
    renderModal([candidate()], onClose);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(createMutate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("on a 409, keeps the modal open and shows an inline error", () => {
    const onClose = vi.fn();
    createMutate.mockImplementation((_body, opts) => {
      opts?.onError?.(new ApiError("A skill named this already exists", 409, "conflict"));
    });
    renderModal([candidate()], onClose);
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("A skill named this already exists");
  });
});
