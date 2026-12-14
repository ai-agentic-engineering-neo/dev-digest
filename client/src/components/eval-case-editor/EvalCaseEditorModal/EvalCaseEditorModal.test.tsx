import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalCasePreview } from "@devdigest/shared";
import messages from "../../../../messages/en/eval.json";
import { ApiError } from "@/lib/api";

const createAsync = vi.fn();
let previewByScope: Record<string, { data?: EvalCasePreview; isError?: boolean; error?: unknown }> = {};
const previewCalls: string[] = [];
const createOwners: unknown[] = [];

vi.mock("@/lib/hooks/eval", () => ({
  useEvalCasePreview: (_id: string, scope: string) => {
    previewCalls.push(scope);
    return previewByScope[scope] ?? {};
  },
  useEvalCase: () => ({}),
  useCreateEvalCase: (owner: unknown) => {
    createOwners.push(owner);
    return { mutateAsync: createAsync, isPending: false };
  },
  useUpdateEvalCase: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { EvalCaseEditorModal } from "./EvalCaseEditorModal";

afterEach(() => {
  cleanup();
  createAsync.mockReset();
  previewCalls.length = 0;
  createOwners.length = 0;
});

const PREVIEW: EvalCasePreview = {
  agent_id: "ag1",
  agent_name: "Security Reviewer",
  source_finding_id: "f1",
  status: "confirmed",
  suggested_name: "stripe-key-leak",
  input_diff: "@@ -1 +1 @@\n+key",
  input_files: ["src/config.ts"],
  pr_meta: { title: "Add stripe", description: null },
  expectations: [{ kind: "must_find", file: "src/config.ts", start_line: 11, end_line: 11 }],
  changed_lines: 3,
  too_large: false,
};

function open(props: Partial<React.ComponentProps<typeof EvalCaseEditorModal>> = {}) {
  const onClose = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <EvalCaseEditorModal
        owner={{ kind: "agent", id: "ag1", name: "Security Reviewer" }}
        findingId="f1"
        onClose={onClose}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return onClose;
}

describe("EvalCaseEditorModal", () => {
  it("saves the previewed case, and blocks Save while the expectations JSON is invalid", async () => {
    previewByScope = { pr: { data: PREVIEW } };
    createAsync.mockResolvedValue({ id: "c1" });
    const onClose = open();
    // the suggested name and the valid badge are shown
    expect(screen.getByDisplayValue("stripe-key-leak")).toBeInTheDocument();
    expect(screen.getByText("valid JSON")).toBeInTheDocument();
    // break the JSON: badge flips and Save is disabled
    const json = screen.getByDisplayValue(/must_find/);
    fireEvent.change(json, { target: { value: "[{" } });
    expect(screen.getByText("invalid JSON")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    // "Expect no findings" repairs the text with a valid whole-diff expectation
    fireEvent.click(screen.getByRole("button", { name: "Expect no findings" }));
    expect(screen.getByText("valid JSON")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // the payload carries the source finding and the new expectations
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(createAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "stripe-key-leak",
        source_finding_id: "f1",
        expectations: [{ kind: "must_not_flag", scope: "whole_diff" }],
      }),
    );
  });

  it("shows a taken name inline under the Name field and keeps the modal open", async () => {
    previewByScope = { pr: { data: PREVIEW } };
    createAsync.mockRejectedValue(new ApiError("name already used", 409, "eval_case_name_taken"));
    const onClose = open();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // inline error names the field
    expect(await screen.findByText("name: name already used")).toBeInTheDocument();
    // not closed
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers 'Trim to this file' for a too-large PR diff and refetches with scope=file", () => {
    previewByScope = {
      pr: { data: { ...PREVIEW, too_large: true, changed_lines: 4000 } },
      file: { data: { ...PREVIEW, input_diff: "@@ small" } },
    };
    open();
    // Save is blocked until trimmed
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Trim to this file" }));
    // the preview was requested again for the file scope, and Save works
    expect(previewCalls).toContain("file");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("tells the user a draft case is a draft", () => {
    previewByScope = { pr: { data: { ...PREVIEW, status: "draft" } } };
    open();
    // draft notice for dismissed-finding cases
    expect(screen.getByRole("note")).toHaveTextContent("Draft");
  });

  it("hands a skill owner to the create hook and names the skill in the subtitle", () => {
    previewByScope = {};
    open({ owner: { kind: "skill", id: "sk1", name: "test-skill" }, findingId: undefined });
    // the create hook is bound to the skill owner (so it posts to /skills/:id/eval-cases)
    expect(createOwners[0]).toEqual({ kind: "skill", id: "sk1", name: "test-skill" });
    // the subtitle shows the skill name
    expect(screen.getByText(/test-skill · /)).toBeInTheDocument();
  });
});
