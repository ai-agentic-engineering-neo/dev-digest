import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Skill, SkillImportPreview } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { mockFetch } from "@/test/fetch-mock";
import { MAX_UPLOAD_BYTES } from "./constants";
import { ImportSkillModal } from "./ImportSkillModal";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PREVIEW: SkillImportPreview = {
  draft: {
    name: "flaky-test-patterns",
    description: "Flag real timers, sleeps and shared state in tests.",
    type: "custom",
    body: "# Flaky tests\nNo sleep().",
  },
  files: [
    { path: "flaky-test-patterns/SKILL.md", size: 812, status: "core", reason: null },
    { path: "flaky-test-patterns/references/examples.md", size: 300, status: "reference", reason: null },
    { path: "flaky-test-patterns/scripts/detect.sh", size: 120, status: "skipped", reason: "executable" },
  ],
  warnings: ["Ignored frontmatter key: allowed-tools"],
};

function renderModal() {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
        <ToastProvider>
          <ImportSkillModal onClose={onClose} onSaved={onSaved} />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { onSaved, onClose };
}

function pick(file: File) {
  fireEvent.change(screen.getByTestId("skill-import-input"), { target: { files: [file] } });
}

const saveButton = () => screen.getByRole("button", { name: "Save skill (disabled)" });

describe("ImportSkillModal", () => {
  it("refuses an unsupported file type before sending anything", async () => {
    const api = mockFetch({});
    renderModal();
    pick(new File(["x"], "skill.txt"));
    expect(await screen.findByText("Unsupported file type. Use .md, .zip or .skill.")).toBeInTheDocument();
    expect(api.calls).toHaveLength(0);
    expect(saveButton()).toBeDisabled();
  });

  it("refuses a file over the 1 MB upload limit before sending anything", async () => {
    const api = mockFetch({});
    renderModal();
    pick(new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "big.zip"));
    expect(await screen.findByText("The file is 1.0 MB; the limit is 1.0 MB.")).toBeInTheDocument();
    expect(api.calls).toHaveLength(0);
  });

  it("previews an archive: trust banner, editable draft, skipped files with reasons, warnings", async () => {
    const api = mockFetch({ "POST /skills/import/preview": () => ({ body: PREVIEW }) });
    renderModal();
    expect(saveButton()).toBeDisabled();
    pick(new File(["PK-zip-bytes"], "flaky.skill"));

    expect(await screen.findByTestId("skill-import-trust")).toHaveTextContent("Review before you trust it");
    expect(api.writes()).toEqual([
      {
        method: "POST",
        path: "/skills/import/preview",
        body: { filename: "flaky.skill", content_base64: btoa("PK-zip-bytes") },
      },
    ]);
    expect(screen.getByLabelText("Name")).toHaveValue("flaky-test-patterns");

    const files = screen.getByTestId("skill-import-files");
    const skipped = within(files).getByText("flaky-test-patterns/scripts/detect.sh").closest("li")!;
    expect(skipped).toHaveAttribute("data-status", "skipped");
    expect(within(skipped).getByText("executable or script, never run")).toBeInTheDocument();
    expect(within(files).getByText("reference (preview only)")).toBeInTheDocument();
    expect(screen.getByText("Ignored frontmatter key: allowed-tools")).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it("saves the edited draft as an imported file, without enabling it", async () => {
    const saved: Skill = {
      id: "s9",
      ...PREVIEW.draft,
      name: "flaky-tests",
      source: "imported_file",
      enabled: false,
      version: 1,
    };
    const api = mockFetch({
      "POST /skills/import/preview": () => ({ body: PREVIEW }),
      "POST /skills": () => ({ status: 201, body: saved }),
    });
    const { onSaved, onClose } = renderModal();
    pick(new File(["# Flaky tests"], "flaky.md"));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "flaky-tests" } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(api.writes()[1]).toEqual({
      method: "POST",
      path: "/skills",
      body: { ...PREVIEW.draft, name: "flaky-tests", body: PREVIEW.draft.body, source: "imported_file" },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the server's error when the archive cannot be read", async () => {
    mockFetch({
      "POST /skills/import/preview": () => ({ status: 422, body: { error: { code: "invalid_archive", message: "Not a zip archive" } } }),
    });
    renderModal();
    pick(new File(["nope"], "broken.zip"));
    expect(await screen.findByText("Not a zip archive")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });
});
