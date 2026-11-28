import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/conventions.json";
import skillsMessages from "../../../../../../../messages/en/skills.json";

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

let candidatesState: ConventionCandidate[] = [];
const extractMutate = vi.fn();
const bulkMutate = vi.fn((body: { ids: string[]; status: ConventionCandidate["status"] }) => {
  candidatesState = candidatesState.map((c) =>
    body.ids.includes(c.id) ? { ...c, status: body.status } : c,
  );
});
const updateMutate = vi.fn(
  ({ conventionId, patch }: { conventionId: string; patch: Partial<ConventionCandidate> }) => {
    candidatesState = candidatesState.map((c) => (c.id === conventionId ? { ...c, ...patch } : c));
  },
);

vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: { id: "r1", full_name: "my-org/my-repo" } }),
}));

vi.mock("@/lib/hooks/conventions", () => ({
  useConventions: () => ({
    data: { scan: null, candidates: candidatesState },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useExtractConventions: () => ({ mutate: extractMutate, isPending: false, isError: false, error: null }),
  useBulkUpdateConventions: () => ({ mutate: bulkMutate, isPending: false }),
  useUpdateConvention: () => ({ mutate: updateMutate, isPending: false }),
}));

import { ConventionsView } from "./ConventionsView";

function renderView() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ conventions: messages, skills: skillsMessages }}>
      <ConventionsView repoId="r1" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  candidatesState = [];
});

afterEach(() => {
  cleanup();
  extractMutate.mockClear();
  bulkMutate.mockClear();
  updateMutate.mockClear();
});

describe("ConventionsView", () => {
  it("shows the empty state when there are no candidates", () => {
    renderView();
    expect(screen.getByText("No conventions extracted yet")).toBeInTheDocument();
  });

  it("clicking Run extraction calls the extract mutation", () => {
    renderView();
    // Empty state also renders a "Run extraction" CTA with the same label as
    // the header button — either one triggers the same mutation.
    const [runButton] = screen.getAllByRole("button", { name: "Run extraction" });
    fireEvent.click(runButton!);
    expect(extractMutate).toHaveBeenCalledTimes(1);
  });

  it("Create skill is disabled at 0 accepted and enabled once >= 1 is accepted", () => {
    candidatesState = [candidate({ id: "1", status: "pending" }), candidate({ id: "2", status: "accepted" })];
    const { rerender } = renderView();
    expect(screen.getByRole("button", { name: "Create skill" })).not.toBeDisabled();

    candidatesState = [candidate({ id: "1", status: "pending" }), candidate({ id: "2", status: "pending" })];
    rerender(
      <NextIntlClientProvider locale="en" messages={{ conventions: messages, skills: skillsMessages }}>
        <ConventionsView repoId="r1" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("button", { name: "Create skill" })).toBeDisabled();
  });

  it("shows '1 of 2 accepted' and updates the accepted count as a card is toggled", () => {
    candidatesState = [candidate({ id: "1", status: "pending" }), candidate({ id: "2", status: "accepted" })];
    const { rerender } = renderView();
    expect(screen.getByText("1 of 2 accepted")).toBeInTheDocument();

    const acceptButtons = screen.getAllByRole("button", { name: "Accept" });
    fireEvent.click(acceptButtons[0]!);
    expect(updateMutate).toHaveBeenCalledWith({ conventionId: "1", patch: { status: "accepted" } });

    rerender(
      <NextIntlClientProvider locale="en" messages={{ conventions: messages, skills: skillsMessages }}>
        <ConventionsView repoId="r1" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("2 of 2 accepted")).toBeInTheDocument();
  });

  it("Deselect all clears every accepted card back to pending", () => {
    candidatesState = [
      candidate({ id: "1", status: "accepted" }),
      candidate({ id: "2", status: "accepted" }),
      candidate({ id: "3", status: "pending" }),
    ];
    const { rerender } = renderView();
    expect(screen.getByText("2 of 3 accepted")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Deselect all" }));
    expect(bulkMutate).toHaveBeenCalledWith({ ids: ["1", "2"], status: "pending" });

    rerender(
      <NextIntlClientProvider locale="en" messages={{ conventions: messages, skills: skillsMessages }}>
        <ConventionsView repoId="r1" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("0 of 3 accepted")).toBeInTheDocument();
  });
});
