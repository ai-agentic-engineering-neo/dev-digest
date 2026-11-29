import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { makeSkill } from "@/test/skill-fixtures";
import { mockApi, renderWithProviders } from "@/test/render";
import { ImportModal } from "./ImportModal";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => push.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PREVIEW = {
  name: "flaky-test-patterns",
  description: "Flag flaky tests",
  type: "custom",
  body: "# Flaky tests",
  ignored_files: [{ path: "scripts/detect.sh", reason: "executable" }],
  warnings: ["Unknown type, using custom"],
};

const pick = (file: File) =>
  fireEvent.change(screen.getByLabelText("Skill file"), { target: { files: [file] } });

describe("ImportModal", () => {
  it("previews the file, then saves the edited fields and opens the skill", async () => {
    const http = mockApi({
      "POST /skills/import/preview": () => ({ body: PREVIEW }),
      "POST /skills/import": () => ({
        status: 201,
        body: makeSkill({ id: "sk7", name: "flaky" }),
      }),
    });
    const onClose = vi.fn();
    renderWithProviders(<ImportModal onClose={onClose} />);

    pick(new File(["hello"], "flaky.zip"));
    expect(await screen.findByText("scripts/detect.sh")).toBeInTheDocument();
    expect(screen.getByText("Ignored files — not extracted, never executed")).toBeInTheDocument();
    expect(screen.getByText(/instructions in your agent’s prompt/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Flaky tests" })).toBeInTheDocument();
    expect(http.sent("POST", "/skills/import/preview")[0]!.body).toEqual({
      filename: "flaky.zip",
      content_base64: btoa("hello"),
    });
    expect(http.sent("POST", "/skills/import")).toHaveLength(0);

    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "flaky" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "rubric" } });
    fireEvent.click(screen.getByRole("button", { name: "Save skill" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills/sk7"));
    expect(onClose).toHaveBeenCalled();
    expect(http.sent("POST", "/skills/import")[0]!.body).toEqual({
      name: "flaky",
      description: "Flag flaky tests",
      type: "rubric",
      body: "# Flaky tests",
      filename: "flaky.zip",
    });
  });

  it("rejects an oversized or unsupported file without uploading it", () => {
    const http = mockApi({});
    renderWithProviders(<ImportModal onClose={vi.fn()} />);
    pick(new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.zip"));
    expect(screen.getByRole("alert")).toHaveTextContent("The file is larger than 2 MB.");
    pick(new File(["x"], "run.sh"));
    expect(screen.getByRole("alert")).toHaveTextContent("Only .md and .zip files can be imported.");
    expect(screen.getByLabelText("Skill file")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Skill file")).toHaveAccessibleDescription(
      "Only .md and .zip files can be imported.",
    );
    expect(http.requests).toHaveLength(0);
  });

  it("encodes a file of exactly 2 MB and shows the server's refusal", async () => {
    const http = mockApi({
      "POST /skills/import/preview": () => ({
        status: 400,
        body: { error: { code: "skill_import_no_markdown", message: "No markdown file found" } },
      }),
    });
    renderWithProviders(<ImportModal onClose={vi.fn()} />);
    pick(new File([new Uint8Array(2 * 1024 * 1024)], "max.zip"));
    expect(await screen.findByText("No markdown file found")).toBeInTheDocument();
    const sent = http.requests[0]!.body as { content_base64: string };
    expect(sent.content_base64).toHaveLength(Math.ceil((2 * 1024 * 1024) / 3) * 4);
    expect(screen.queryByRole("button", { name: "Save skill" })).not.toBeInTheDocument();
  });
});
