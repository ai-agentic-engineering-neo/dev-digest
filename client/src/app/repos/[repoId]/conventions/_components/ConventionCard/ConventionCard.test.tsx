import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/conventions.json";

const mutate = vi.fn();
vi.mock("@/lib/hooks/conventions", () => ({
  useUpdateConvention: () => ({ mutate, isPending: false }),
}));

const writeText = vi.fn().mockResolvedValue(undefined);
Object.assign(navigator, { clipboard: { writeText } });

import { ConventionCard } from "./ConventionCard";

afterEach(() => {
  cleanup();
  mutate.mockReset();
  writeText.mockClear();
});

function candidate(o: Partial<ConventionCandidate> = {}): ConventionCandidate {
  return {
    id: "c1",
    rule: "Error messages must start with a capital letter",
    category: "error-handling",
    evidence_path: "src/lib/api.ts",
    evidence_start_line: 10,
    evidence_end_line: 20,
    evidence_snippet: "throw new Error('boom')",
    confidence: 0.9,
    status: "pending",
    ...o,
  };
}

function renderCard(c: ConventionCandidate) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ conventions: messages }}>
      <ConventionCard repoId="r1" candidate={c} />
    </NextIntlClientProvider>,
  );
}

describe("ConventionCard", () => {
  it("accept button calls the update mutation with status: accepted", () => {
    renderCard(candidate());
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0]![0]).toEqual({ conventionId: "c1", patch: { status: "accepted" } });
  });

  it("reject button calls the update mutation with status: rejected", () => {
    renderCard(candidate());
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0]![0]).toEqual({ conventionId: "c1", patch: { status: "rejected" } });
  });

  it("edit → Save calls the mutation with the new rule text", () => {
    renderCard(candidate());
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const input = screen.getByLabelText("Edit");
    fireEvent.change(input, { target: { value: "New rule text" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0]![0]).toEqual({ conventionId: "c1", patch: { rule: "New rule text" } });
    // Edit mode closes immediately; the cache's optimistic update (tested in
    // hooks/conventions.ts, not mocked here) is what actually reflects the
    // new rule text back into `candidate.rule` on the next render.
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("edit → Cancel reverts without calling the mutation", () => {
    renderCard(candidate());
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const input = screen.getByLabelText("Edit");
    fireEvent.change(input, { target: { value: "Something else entirely" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("Error messages must start with a capital letter")).toBeInTheDocument();
  });

  it("copy button copies the evidence snippet and flips to the copied state", async () => {
    renderCard(candidate());
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("throw new Error('boom')");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("shows the path:a-b evidence header and snippet", () => {
    renderCard(candidate());
    expect(screen.getByText("src/lib/api.ts:10-20")).toBeInTheDocument();
    expect(screen.getByText("throw new Error('boom')")).toBeInTheDocument();
  });
});
