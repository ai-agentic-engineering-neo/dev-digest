import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SkillImportPreview } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { ApiError } from "@/lib/api";
import { ImportSkillModal } from "./ImportSkillModal";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

const previewMutate = vi.fn();
const createMutate = vi.fn();
vi.mock("@/lib/hooks/skills", () => ({
  usePreviewSkillImport: () => ({ mutateAsync: previewMutate, isPending: false }),
  useCreateSkill: () => ({ mutateAsync: createMutate, isPending: false }),
}));

const PREVIEW: SkillImportPreview = {
  name: "flaky-test-patterns",
  description: "Use on every PR that adds tests.",
  type: "rubric",
  body: "# Flaky test patterns\n\nAvoid sleeps.",
  source_kind: "archive",
  files: [
    { path: "flaky/SKILL.md", status: "used", reason: "Skill definition" },
    { path: "flaky/scripts/detect.sh", status: "skipped", reason: "Executable — never run or stored" },
  ],
  warnings: ["1 executable file(s) were ignored. Skills are text only."],
};

function renderModal(onClose = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ImportSkillModal onClose={onClose} />
    </NextIntlClientProvider>,
  );
  return { onClose };
}

const pick = (file: File) => fireEvent.change(screen.getByLabelText(messages.import.fileLabel), { target: { files: [file] } });

beforeEach(() => {
  push.mockReset();
  previewMutate.mockReset();
  createMutate.mockReset();
});
afterEach(cleanup);

describe("ImportSkillModal", () => {
  it("previews an upload without saving, then saves it disabled on confirm", async () => {
    previewMutate.mockResolvedValue(PREVIEW);
    createMutate.mockResolvedValue({ ...PREVIEW, id: "sk-1", source: "imported_file", enabled: false, version: 1 });
    const { onClose } = renderModal();

    pick(new File(["# Flaky"], "flaky.zip", { type: "application/zip" }));

    expect(await screen.findByTestId("import-trust-warning")).toHaveTextContent(messages.import.trustTitle);
    expect(previewMutate).toHaveBeenCalledWith({ filename: "flaky.zip", content_base64: btoa("# Flaky") });
    expect(screen.getByDisplayValue("flaky-test-patterns")).toBeInTheDocument();
    expect(screen.getByText("flaky/scripts/detect.sh")).toBeInTheDocument();
    expect(screen.getByText(messages.import.skipped)).toBeInTheDocument();
    expect(screen.getByText(PREVIEW.warnings[0]!)).toBeInTheDocument();
    expect(screen.getByTestId("import-body-preview")).toHaveTextContent("Avoid sleeps.");
    // Nothing is stored until the user confirms.
    expect(createMutate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByDisplayValue("flaky-test-patterns"), { target: { value: "flaky-tests" } });
    fireEvent.click(screen.getByRole("button", { name: /Save skill/ }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills/sk-1"));
    expect(createMutate).toHaveBeenCalledWith({
      name: "flaky-tests",
      description: PREVIEW.description,
      type: "rubric",
      body: PREVIEW.body,
      source: "imported_file",
      enabled: false,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("cancel after preview never creates a skill", async () => {
    previewMutate.mockResolvedValue(PREVIEW);
    const { onClose } = renderModal();
    pick(new File(["x"], "SKILL.md"));
    await screen.findByTestId("import-trust-warning");
    fireEvent.click(screen.getByRole("button", { name: messages.import.cancel }));
    expect(onClose).toHaveBeenCalled();
    expect(createMutate).not.toHaveBeenCalled();
  });

  it("rejects unsupported files before uploading", async () => {
    renderModal();
    pick(new File(["#!/bin/sh"], "run.sh"));
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.import.unsupported);
    expect(previewMutate).not.toHaveBeenCalled();
  });

  it("shows the server's error for a rejected archive", async () => {
    previewMutate.mockRejectedValue(new ApiError("The archive has no SKILL.md", 422, "skill_import_invalid"));
    renderModal();
    pick(new File(["x"], "empty.zip"));
    expect(await screen.findByRole("alert")).toHaveTextContent("The archive has no SKILL.md");
  });

  it("requires a description before saving", async () => {
    previewMutate.mockResolvedValue({ ...PREVIEW, description: "" });
    renderModal();
    pick(new File(["x"], "SKILL.md"));
    await screen.findByTestId("import-trust-warning");
    fireEvent.click(screen.getByRole("button", { name: /Save skill/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.editor.required);
    expect(createMutate).not.toHaveBeenCalled();
  });
});
