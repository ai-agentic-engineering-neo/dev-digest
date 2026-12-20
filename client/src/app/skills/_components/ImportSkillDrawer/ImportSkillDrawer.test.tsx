import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { SkillImportPreview } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import { ImportSkillDrawer } from "./ImportSkillDrawer";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

const FILE_CONTENT = "---\nname: flaky-tests\n---\n# Flaky tests\n\n- Flag sleep-based waits";

const PREVIEW: SkillImportPreview = {
  name: "flaky-tests",
  description: "Flag tests that depend on timing or order.",
  type: "rubric",
  body: "# Flaky tests\n\n- Flag sleep-based waits",
  skipped_files: ["scripts/install.sh", "bin/helper"],
  warnings: ["Ignored front-matter key: allowed-tools"],
};

const fetchMock = vi.fn();
let previewStatus = 200;

function isCall(call: unknown[], pathEnd: string, method: string): boolean {
  const [url, init] = call as [string, RequestInit | undefined];

  return url.endsWith(pathEnd) && (init?.method ?? "GET") === method;
}

function getCreateCalls() {
  return fetchMock.mock.calls.filter((call) => {
    return isCall(call, "/skills", "POST");
  });
}

function getPreviewCalls() {
  return fetchMock.mock.calls.filter((call) => {
    return isCall(call, "/skills/import/preview", "POST");
  });
}

beforeEach(() => {
  previewStatus = 200;
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/skills/import/preview")) {
      if (previewStatus !== 200) {
        return new Response(JSON.stringify({ error: { code: "bad_request", message: "No SKILL.md in the archive." } }), {
          status: previewStatus,
        });
      }

      return new Response(JSON.stringify(PREVIEW), { status: 200 });
    }

    if (url.endsWith("/skills") && init?.method === "POST") {
      const input = JSON.parse(String(init.body));

      return new Response(JSON.stringify({ id: "new1", version: 1, ...input }), { status: 201 });
    }

    return new Response("[]", { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  push.mockClear();
  vi.unstubAllGlobals();
});

function renderDrawer(onClose = vi.fn()) {
  renderWithProviders(
    <ToastProvider>
      <ImportSkillDrawer onClose={onClose} />
    </ToastProvider>,
  );

  return onClose;
}

function pickFile(file: File) {
  fireEvent.change(screen.getByLabelText("Skill file"), { target: { files: [file] } });
}

describe("ImportSkillDrawer", () => {
  it("shows the preview without saving anything", async () => {
    renderDrawer();
    pickFile(new File([FILE_CONTENT], "SKILL.md", { type: "text/markdown" }));

    expect(
      await screen.findByText(/Importing a skill puts someone else's instructions into your agents' prompts/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("flaky-tests");
    expect(screen.getByRole("heading", { name: "Flaky tests" })).toBeInTheDocument();
    expect(screen.getByText("Not imported — never run or stored")).toBeInTheDocument();
    expect(screen.getByText("scripts/install.sh")).toBeInTheDocument();
    expect(screen.getByText("bin/helper")).toBeInTheDocument();
    expect(screen.getByText("Ignored front-matter key: allowed-tools")).toBeInTheDocument();

    const [, previewInit] = getPreviewCalls()[0] as [string, RequestInit];

    expect(JSON.parse(String(previewInit.body))).toEqual({ filename: "SKILL.md", content_base64: btoa(FILE_CONTENT) });
    expect(getCreateCalls()).toHaveLength(0);
  });

  it("switches the body between rendered and raw", async () => {
    renderDrawer();
    pickFile(new File([FILE_CONTENT], "SKILL.md"));
    await screen.findByRole("heading", { name: "Flaky tests" });

    fireEvent.click(screen.getByRole("button", { name: "Raw" }));

    expect(screen.queryByRole("heading", { name: "Flaky tests" })).not.toBeInTheDocument();
    expect(screen.getByText(/# Flaky tests/)).toBeInTheDocument();
  });

  it("shows the raw body like the editor, read-only, and Preview switches back", async () => {
    renderDrawer();
    pickFile(new File([FILE_CONTENT], "SKILL.md"));
    await screen.findByRole("heading", { name: "Flaky tests" });

    fireEvent.click(screen.getByRole("button", { name: "Raw" }));

    expect(screen.getByTestId("skill-body-highlight")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Skill body" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Preview" }));

    expect(screen.getByRole("heading", { name: "Flaky tests" })).toBeInTheDocument();
  });

  it("saves the edited skill as an imported, disabled skill on confirm", async () => {
    const onClose = renderDrawer();
    pickFile(new File([FILE_CONTENT], "SKILL.md"));
    await screen.findByLabelText("Name");

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "flaky-tests-v2" } });
    fireEvent.click(screen.getByRole("button", { name: "Import skill" }));

    await waitFor(() => {
      expect(getCreateCalls()).toHaveLength(1);
    });

    const [, createInit] = getCreateCalls()[0] as [string, RequestInit];

    expect(JSON.parse(String(createInit.body))).toEqual({
      name: "flaky-tests-v2",
      description: PREVIEW.description,
      type: PREVIEW.type,
      body: PREVIEW.body,
      source: "imported_file",
      enabled: false,
    });

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/skills/new1?tab=preview");
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("goes back to the file picker", async () => {
    renderDrawer();
    pickFile(new File([FILE_CONTENT], "SKILL.md"));
    await screen.findByLabelText("Name");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(screen.getByLabelText("Skill file")).toBeInTheDocument();
    expect(getCreateCalls()).toHaveLength(0);
  });

  it("rejects files that are too large or of the wrong type before uploading", () => {
    renderDrawer();

    pickFile(new File([new Uint8Array(1024 * 1024 + 1)], "huge.md"));

    expect(screen.getByRole("alert")).toHaveTextContent("The file is larger than 1 MB.");

    pickFile(new File(["echo hi"], "install.sh"));

    expect(screen.getByRole("alert")).toHaveTextContent("Choose a .md, .markdown or .zip file.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the server's message when the file can't be imported", async () => {
    previewStatus = 400;
    renderDrawer();
    pickFile(new File(["PK"], "bundle.zip"));

    expect(await screen.findByText("No SKILL.md in the archive.")).toBeInTheDocument();
    expect(getCreateCalls()).toHaveLength(0);
  });
});
