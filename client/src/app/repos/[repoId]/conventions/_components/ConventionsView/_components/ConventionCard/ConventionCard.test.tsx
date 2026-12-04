import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import conventions from "../../../../../../../../../messages/en/conventions.json";
import { ConventionCard } from "./ConventionCard";
import { confidenceColor, toPercent } from "./helpers";

afterEach(cleanup);

const CANDIDATE: ConventionCandidate = {
  id: "c1",
  rule: "Always use async/await instead of .then() chains",
  evidence_path: "src/api/users.ts",
  evidence_snippet: "const user = await db.users.find(id);",
  confidence: 0.78,
  accepted: false,
};

const onReject = vi.fn();

function renderCard(candidate = CANDIDATE, evidenceHref?: string) {
  const onChange = vi.fn();
  onReject.mockReset();
  render(
    <NextIntlClientProvider locale="en" messages={{ conventions }}>
      <ConventionCard candidate={candidate} evidenceHref={evidenceHref} onChange={onChange} onReject={onReject} />
    </NextIntlClientProvider>,
  );
  return onChange;
}

describe("ConventionCard", () => {
  it("shows the rule, its evidence and the confidence", () => {
    renderCard();
    expect(screen.getByText(CANDIDATE.rule)).toBeInTheDocument();
    expect(screen.getByText("src/api/users.ts")).toBeInTheDocument();
    expect(screen.getByText("const user = await db.users.find(id);")).toBeInTheDocument();
    expect(screen.getByText("78%")).toBeInTheDocument();
  });

  it("links the evidence path to the file on GitHub in a new tab", () => {
    const href = "https://github.com/acme/payments-api/blob/main/src/api/users.ts";
    renderCard(CANDIDATE, href);
    const link = screen.getByRole("link", { name: "src/api/users.ts" });
    expect(link).toHaveAttribute("href", href);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows the evidence path as plain text when there is no link", () => {
    renderCard();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("src/api/users.ts")).toBeInTheDocument();
  });

  it("accepts a pending candidate", () => {
    const onChange = renderCard();
    fireEvent.click(screen.getByRole("button", { name: /Accept/ }));
    expect(onChange).toHaveBeenCalledWith({ accepted: true });
  });

  it("clicking Accepted again unaccepts it", () => {
    const onChange = renderCard({ ...CANDIDATE, accepted: true });
    const accepted = screen.getByRole("button", { name: /Accepted/ });
    expect(accepted).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(accepted);
    expect(onChange).toHaveBeenCalledWith({ accepted: false });
  });

  it("Reject discards the candidate, whatever its state", () => {
    const onChange = renderCard();
    fireEvent.click(screen.getByRole("button", { name: /Reject/ }));
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("edits the rule text", () => {
    const onChange = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit rule" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Prefer async/await  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onChange).toHaveBeenCalledWith({ rule: "Prefer async/await" });
    expect(screen.getByText(CANDIDATE.rule)).toBeInTheDocument();
  });

  it("cancelling an edit sends nothing", () => {
    const onChange = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit rule" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Other" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("confidence helpers", () => {
  it("rounds to a clamped percent and picks the colour", () => {
    expect(toPercent(0.914)).toBe(91);
    expect(toPercent(1.4)).toBe(100);
    expect(confidenceColor(0.8)).toBe("var(--ok)");
    expect(confidenceColor(0.79)).toBe("var(--warn)");
  });
});
