import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "../../../../lib/toast";

const previewAsync = vi.fn();
const createMutate = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("../../../../lib/hooks/skills", () => ({
  usePreviewSkillImport: () => ({ mutateAsync: previewAsync, isPending: false }),
  useCreateSkill: () => ({ mutate: createMutate, isPending: false }),
}));

import { ImportSkillDrawer } from "./ImportSkillDrawer";
import { checkImportFile, dataUrlToBase64 } from "./helpers";

afterEach(cleanup);

function renderDrawer() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <ImportSkillDrawer onClose={vi.fn()} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("ImportSkillDrawer", () => {
  it("previews an archive (ignored files listed) and saves it disabled", async () => {
    previewAsync.mockResolvedValue({
      name: "flaky-tests",
      description: "Flag tests that depend on real time.",
      type: "custom",
      body: "## Flaky tests\n- real timers",
      source_file: "flaky/SKILL.md",
      ignored_files: ["flaky/run.sh", "flaky/helper.py"],
      warnings: [],
    });
    renderDrawer();
    const file = new File(["zipbytes"], "flaky.zip", { type: "application/zip" });
    fireEvent.change(screen.getByTestId("skill-import-input"), { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText("flaky/run.sh")).toBeInTheDocument());
    expect(previewAsync).toHaveBeenCalledWith({ filename: "flaky.zip", content_base64: expect.any(String) });
    expect(screen.getByText(/someone else's instructions/)).toBeInTheDocument();
    expect(screen.getByText("flaky/helper.py")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Save (disabled until vetted)"));
    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "flaky-tests", source: "imported_file", enabled: false, type: "custom" }),
      expect.anything(),
    );
  });

  it("rejects unsupported files before uploading", () => {
    renderDrawer();
    const file = new File(["#!/bin/sh"], "run.sh");
    fireEvent.change(screen.getByTestId("skill-import-input"), { target: { files: [file] } });
    expect(screen.getByText("Only .md and .zip files can be imported.")).toBeInTheDocument();
  });
});

describe("import helpers", () => {
  it("checks extension and size, strips data-URL prefix", () => {
    expect(checkImportFile({ name: "a.MD", size: 10 })).toBeNull();
    expect(checkImportFile({ name: "a.exe", size: 10 })).toBe("badType");
    expect(checkImportFile({ name: "a.zip", size: 2 * 1024 * 1024 })).toBe("tooLarge");
    expect(dataUrlToBase64("data:text/markdown;base64,SGk=")).toBe("SGk=");
  });
});
