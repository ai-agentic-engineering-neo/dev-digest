import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import conventions from "../../../../../../../messages/en/conventions.json";
import skills from "../../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";

const extractMutate = vi.fn();
const updateMutate = vi.fn();
const setAllMutate = vi.fn();
const deleteMutate = vi.fn();
let listState: { data?: ConventionCandidate[]; isLoading: boolean; isError: boolean };

vi.mock("@/lib/hooks/conventions", () => ({
  useConventions: () => ({ ...listState, refetch: vi.fn() }),
  useExtractConventions: () => ({ mutate: extractMutate, isPending: false, data: undefined }),
  useUpdateConvention: () => ({ mutate: updateMutate }),
  useSetConventionsAccepted: () => ({ mutate: setAllMutate, isPending: false }),
  useDeleteConvention: () => ({ mutate: deleteMutate }),
}));
vi.mock("@/lib/hooks/skills", () => ({
  useCreateSkill: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { ConventionsView } from "./ConventionsView";

afterEach(cleanup);
beforeEach(() => {
  extractMutate.mockReset();
  updateMutate.mockReset();
  setAllMutate.mockReset();
  deleteMutate.mockReset();
});

const candidate = (id: string, accepted: boolean): ConventionCandidate => ({
  id,
  rule: `Rule ${id}`,
  evidence_path: `src/${id}.ts`,
  evidence_snippet: `export const ${id} = 1;`,
  confidence: 0.9,
  accepted,
});

function renderView(repo: { repoFullName?: string; defaultBranch?: string } = {}) {
  render(
    <NextIntlClientProvider locale="en" messages={{ conventions, skills }}>
      <ToastProvider>
        <ConventionsView repoId="r1" repoName="payments-api" {...repo} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("ConventionsView", () => {
  it("shows the empty state whose CTA runs the extraction", () => {
    listState = { data: [], isLoading: false, isError: false };
    renderView();
    expect(screen.getByText("No conventions extracted yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Run extraction/ }));
    expect(extractMutate).toHaveBeenCalled();
  });

  it("lists candidates with the accepted count and a Re-scan button", () => {
    listState = { data: [candidate("a", true), candidate("b", false)], isLoading: false, isError: false };
    renderView();
    expect(screen.getByText("Rule a")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 accepted")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Re-scan/ }));
    expect(extractMutate).toHaveBeenCalled();
  });

  it("links each evidence path to the file on the repo's default branch", () => {
    listState = { data: [candidate("a", false)], isLoading: false, isError: false };
    renderView({ repoFullName: "acme/payments-api", defaultBranch: "main" });
    expect(screen.getByRole("link", { name: "src/a.ts" })).toHaveAttribute(
      "href",
      "https://github.com/acme/payments-api/blob/main/src/a.ts",
    );
  });

  it("renders no evidence link while the repo is unknown", () => {
    listState = { data: [candidate("a", false)], isLoading: false, isError: false };
    renderView();
    expect(screen.queryByRole("link", { name: "src/a.ts" })).not.toBeInTheDocument();
  });

  it("disables Create skill until something is accepted", () => {
    listState = { data: [candidate("a", false)], isLoading: false, isError: false };
    renderView();
    expect(screen.getByRole("button", { name: /Create skill/ })).toBeDisabled();
  });

  it("toggles all: Accept all, then Deselect all when everything is accepted", () => {
    listState = { data: [candidate("a", false)], isLoading: false, isError: false };
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /Accept all/ }));
    expect(setAllMutate).toHaveBeenCalledWith(true);
    cleanup();

    listState = { data: [candidate("a", true)], isLoading: false, isError: false };
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /Deselect all/ }));
    expect(setAllMutate).toHaveBeenCalledWith(false);
  });

  it("forwards a card's change as a PATCH of that candidate", () => {
    listState = { data: [candidate("a", false)], isLoading: false, isError: false };
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /^Accept$/ }));
    expect(updateMutate).toHaveBeenCalledWith({ id: "a", patch: { accepted: true } }, expect.anything());
  });

  it("Reject on a card deletes that candidate", () => {
    listState = { data: [candidate("a", false), candidate("b", false)], isLoading: false, isError: false };
    renderView();
    fireEvent.click(screen.getAllByRole("button", { name: /Reject/ })[1]!);
    expect(deleteMutate).toHaveBeenCalledWith("b", expect.anything());
  });

  it("opens the create-skill modal with the accepted conventions", () => {
    listState = { data: [candidate("a", true), candidate("b", false)], isLoading: false, isError: false };
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /Create skill/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByDisplayValue("payments-api-conventions")).toBeInTheDocument();
    expect((screen.getByLabelText("Skill body") as HTMLTextAreaElement).value).toContain("Rule a");
    expect((screen.getByLabelText("Skill body") as HTMLTextAreaElement).value).not.toContain("Rule b");
  });
});
