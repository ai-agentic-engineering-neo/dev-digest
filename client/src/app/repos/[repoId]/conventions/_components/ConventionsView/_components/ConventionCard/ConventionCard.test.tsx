import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import messages from "../../../../../../../../../messages/en/conventions.json";
import { CONVENTION_RULE_MAX } from "./constants";
import { ConventionCard } from "./ConventionCard";

afterEach(cleanup);

const CONVENTION: ConventionCandidate = {
  id: "c1",
  rule: "Route handlers return errors through the shared AppError envelope.",
  evidence_path: "src/platform/errors.ts",
  evidence_snippet: "throw new AppError('not_found', 404);",
  confidence: 0.82,
  accepted: false,
  status: "pending",
  category: "error-handling",
  evidence_start_line: 12,
  evidence_end_line: 14,
  evidence_url: "https://github.com/acme/payments-api/blob/abc123/src/platform/errors.ts#L12-L14",
  created_at: "2026-11-29T10:00:00.000Z",
};

function renderCard(over: Partial<ConventionCandidate> = {}, onSaveRule = vi.fn().mockResolvedValue(undefined)) {
  const onSetStatus = vi.fn();
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ conventions: messages }}>
      <ConventionCard convention={{ ...CONVENTION, ...over }} onSetStatus={onSetStatus} onSaveRule={onSaveRule} />
    </NextIntlClientProvider>,
  );
  return { onSetStatus, onSaveRule };
}

describe("ConventionCard", () => {
  it("renders the rule, category, evidence link, snippet and confidence; no status tag while pending", () => {
    renderCard();
    expect(screen.getByText(CONVENTION.rule)).toBeInTheDocument();
    expect(screen.getByText("error-handling")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /src\/platform\/errors\.ts:12-14/ });
    expect(link).toHaveAttribute("href", CONVENTION.evidence_url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(CONVENTION.evidence_snippet)).toBeInTheDocument();
    expect(screen.getByText("82%")).toBeInTheDocument();
    expect(screen.queryByText("Accepted")).not.toBeInTheDocument();
    expect(screen.queryByText("Rejected")).not.toBeInTheDocument();
  });

  it("shows the evidence path as plain text when there is no URL", () => {
    renderCard({ evidence_url: null });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("src/platform/errors.ts:12-14")).toBeInTheDocument();
  });

  it("accepts and rejects a pending card", () => {
    const { onSetStatus } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onSetStatus).toHaveBeenLastCalledWith("accepted");
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onSetStatus).toHaveBeenLastCalledWith("rejected");
  });

  it("returns an accepted card to pending when Accept is clicked again", () => {
    const { onSetStatus } = renderCard({ status: "accepted", accepted: true });
    expect(screen.getByText("Accepted")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onSetStatus).toHaveBeenCalledWith("pending");
  });

  it("returns a rejected card to pending when Reject is clicked again", () => {
    const { onSetStatus } = renderCard({ status: "rejected" });
    expect(screen.getByText("Rejected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onSetStatus).toHaveBeenCalledWith("pending");
  });

  it("edits the rule and saves the trimmed text", async () => {
    const { onSaveRule } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const box = screen.getByLabelText("Convention rule");
    expect(box).toHaveValue(CONVENTION.rule);
    fireEvent.change(box, { target: { value: "  Use AppError for every handler error.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSaveRule).toHaveBeenCalledWith("Use AppError for every handler error.");
    await waitFor(() => expect(screen.queryByLabelText("Convention rule")).not.toBeInTheDocument());
  });

  it("cancel discards the edit without saving", () => {
    const { onSaveRule } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Convention rule"), { target: { value: "Something else" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onSaveRule).not.toHaveBeenCalled();
    expect(screen.getByText(CONVENTION.rule)).toBeInTheDocument();
  });

  it("blocks an empty or over-long rule", () => {
    const { onSaveRule } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const box = screen.getByLabelText("Convention rule");

    fireEvent.change(box, { target: { value: "   " } });
    expect(screen.getByRole("alert")).toHaveTextContent("The rule can't be empty.");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(box, { target: { value: "x".repeat(CONVENTION_RULE_MAX + 1) } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      `${CONVENTION_RULE_MAX + 1} characters; the limit is ${CONVENTION_RULE_MAX}.`,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSaveRule).not.toHaveBeenCalled();
  });

  it("keeps the editor open with the text when saving fails", async () => {
    const onSaveRule = vi.fn().mockRejectedValue(new Error("boom"));
    renderCard({}, onSaveRule);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Convention rule"), { target: { value: "New rule" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    expect(screen.getByLabelText("Convention rule")).toHaveValue("New rule");
  });
});
