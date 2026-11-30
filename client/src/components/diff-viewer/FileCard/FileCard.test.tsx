import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import shell from "../../../../messages/en/shell.json";
import type { DiffFindingApi } from "../findings";
import { FileCard } from "./FileCard";

afterEach(cleanup);

const FILE = {
  path: "src/a.ts",
  additions: 1,
  deletions: 0,
  patch: "@@ -1,2 +1,3 @@\n ctx line\n+added line\n tail line",
};

function finding(over: Partial<FindingRecord>): FindingRecord {
  return {
    id: "f",
    severity: "CRITICAL",
    category: "security",
    title: "A finding",
    file: "src/a.ts",
    start_line: 2,
    end_line: 2,
    rationale: "r",
    confidence: 0.9,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
    ...over,
  };
}

function renderCard(findings?: Partial<DiffFindingApi>) {
  const api: DiffFindingApi | undefined = findings && {
    findings: [],
    show: true,
    renderFinding: (f) => <div>card:{f.title}</div>,
    ...findings,
  };
  return render(
    <NextIntlClientProvider locale="en" messages={{ shell }}>
      <FileCard file={FILE} findings={api} />
    </NextIntlClientProvider>,
  );
}

describe("FileCard findings", () => {
  it("marks the file, stripes+labels the finding line, renders the card under it and an off-patch block", () => {
    renderCard({
      findings: [
        finding({ id: "1", title: "On line", start_line: 2 }),
        finding({ id: "2", title: "Gone line", severity: "WARNING", start_line: 99 }),
      ],
    });

    expect(screen.getByRole("img", { name: "Highest finding severity: blocker" })).toBeInTheDocument();

    const label = screen.getByText("blocker");
    expect(label.parentElement).toHaveClass("border-l-crit");
    const lineWrap = label.parentElement!.parentElement!;
    expect(within(lineWrap).getByText("added line")).toBeInTheDocument();
    expect(within(lineWrap).getByText("card:On line")).toBeInTheDocument();
    expect(within(lineWrap).queryByText("card:Gone line")).not.toBeInTheDocument();

    expect(screen.getByText("1 finding(s) outside the diff")).toBeInTheDocument();
    expect(screen.getByText("card:Gone line")).toBeInTheDocument();
  });

  it("hides finding cards when show=false but keeps dot, stripe and label", () => {
    renderCard({
      show: false,
      findings: [finding({ title: "On line" }), finding({ id: "2", title: "Gone", start_line: 99 })],
    });
    expect(screen.queryByText(/^card:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/outside the diff/)).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /blocker/ })).toBeInTheDocument();
    expect(screen.getByText("blocker")).toBeInTheDocument();
  });

  it("renders a dismissed finding but gives it no dot, stripe or label", () => {
    renderCard({ findings: [finding({ title: "Old news", dismissed_at: "2026-01-01" })] });
    expect(screen.getByText("card:Old news")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByText("blocker")).not.toBeInTheDocument();
  });

  it("without the findings API the card behaves as before", () => {
    renderCard(undefined);
    expect(screen.getByText("added line")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByText("blocker")).not.toBeInTheDocument();
  });
});
