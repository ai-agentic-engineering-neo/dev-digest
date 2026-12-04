import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import conventions from "../../../../../../../../../messages/en/conventions.json";
import skills from "../../../../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { ApiError } from "@/lib/api";

const createMutate = vi.fn();
vi.mock("@/lib/hooks/skills", () => ({
  useCreateSkill: () => ({ mutate: createMutate, isPending: false }),
}));

import { CreateSkillModal } from "./CreateSkillModal";

afterEach(cleanup);
beforeEach(() => {
  createMutate.mockReset();
});

const ACCEPTED: ConventionCandidate[] = [
  {
    id: "c1",
    rule: "Redis access goes through src/lib/redis.ts singleton",
    evidence_path: "src/lib/redis.ts",
    evidence_snippet: "export const redis = new Redis(config.redisUrl);",
    confidence: 0.85,
    accepted: true,
  },
];

function renderModal(onClose = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ conventions, skills }}>
      <ToastProvider>
        <CreateSkillModal repoName="payments-api" accepted={ACCEPTED} onClose={onClose} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
  return onClose;
}

describe("CreateSkillModal", () => {
  it("is prefilled from the accepted conventions", () => {
    renderModal();
    expect(screen.getByDisplayValue("payments-api-conventions")).toBeInTheDocument();
    expect(screen.getByDisplayValue("1 house convention extracted from payments-api")).toBeInTheDocument();
    expect((screen.getByLabelText("Skill body") as HTMLTextAreaElement).value).toContain(
      "Redis access goes through src/lib/redis.ts singleton",
    );
    expect(screen.getByText("1 accepted convention")).toBeInTheDocument();
  });

  it("saves the edited skill as an extracted convention and closes", () => {
    createMutate.mockImplementation((input, opts) => opts.onSuccess({ ...input, id: "sk1" }));
    const onClose = renderModal();
    fireEvent.change(screen.getByDisplayValue("payments-api-conventions"), {
      target: { value: "payments-rules" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create skill/ }));
    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "payments-rules",
        type: "convention",
        source: "extracted",
        enabled: true,
      }),
      expect.anything(),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("shows a name error on 409 and stays open", () => {
    createMutate.mockImplementation((_input, opts) => opts.onError(new ApiError("exists", 409)));
    const onClose = renderModal();
    fireEvent.click(screen.getByRole("button", { name: /Create skill/ }));
    expect(screen.getByText(skills.config.nameTaken)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not save an invalid name", () => {
    renderModal();
    fireEvent.change(screen.getByDisplayValue("payments-api-conventions"), {
      target: { value: "Not Kebab" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create skill/ }));
    expect(createMutate).not.toHaveBeenCalled();
  });

  it("Cancel closes without saving", () => {
    const onClose = renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(createMutate).not.toHaveBeenCalled();
  });
});
