import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../../../../messages/en/eval.json";
import { ApiError } from "@/lib/api";

const mocks = vi.hoisted(() => ({
  preview: vi.fn(),
  doImport: vi.fn(),
  success: vi.fn(),
}));
vi.mock("@/lib/hooks/eval", () => ({
  usePreviewSkillCaseImport: () => ({ mutate: mocks.preview, isPending: false }),
  useImportSkillCases: () => ({ mutate: mocks.doImport, isPending: false }),
}));
vi.mock("@/lib/toast", () => ({ notify: { success: mocks.success, error: vi.fn() } }));

import { ImportCasesModal } from "./ImportCasesModal";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const item = (over: Record<string, unknown>) => ({ file: "pasted.json", index: 0, name: "c", status: "new", field: null, reason: null, ...over });

function open() {
  const onClose = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <ImportCasesModal skill={{ id: "sk1", name: "test-skill" }} onClose={onClose} />
    </NextIntlClientProvider>,
  );
  fireEvent.change(screen.getByPlaceholderText(/Paste the JSON/), { target: { value: "{}" } });
  return onClose;
}

describe("ImportCasesModal", () => {
  it("previews without importing, offers Replace only on changed cases and sends the chosen names", async () => {
    const onClose = open();
    mocks.preview.mockImplementation((_b, o) =>
      o.onSuccess({ items: [item({ name: "n1" }), item({ name: "ch", status: "changed", index: 1 }), item({ name: "s", status: "same", index: 2 })] }),
    );
    mocks.doImport.mockImplementation((_b, o) => o.onSuccess({ saved: 1, replaced: 1, skipped: 1, invalid: 0, dataset_version: 2 }));
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    // preview only: nothing imported yet
    expect(mocks.doImport).not.toHaveBeenCalled();
    // exactly one Replace checkbox, for the changed case
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    // the file and the replace name are sent
    expect(mocks.doImport).toHaveBeenCalledWith(
      { files: [{ name: "pasted.json", content: "{}" }], replace: ["ch"] },
      expect.anything(),
    );
    // counts toast and close
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.success).toHaveBeenCalledWith("1 saved, 1 replaced, 1 skipped, 0 invalid");
  });

  it("renders markup in a case name and an invalid reason as plain text", () => {
    open();
    mocks.preview.mockImplementation((_b, o) =>
      o.onSuccess({ items: [item({ name: "<b>x</b>", status: "invalid", field: "diff", reason: "<i>bad</i>" })] }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    // literal text, no element
    expect(screen.getByText("<b>x</b>")).toBeInTheDocument();
    expect(screen.getByText("diff: <i>bad</i>")).toBeInTheDocument();
    expect(document.querySelector("b")).toBeNull();
  });

  it("shows the reason of a 422 invalid_import inline", () => {
    open();
    mocks.preview.mockImplementation((_b, o) =>
      o.onError(new ApiError("x", 422, "invalid_import", { reason: "invalid_json", file: "pasted.json" })),
    );
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    // inline reason
    expect(screen.getByRole("alert")).toHaveTextContent("pasted.json is not valid JSON.");
  });
});
