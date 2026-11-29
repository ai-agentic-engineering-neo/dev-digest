import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../messages/en/shell.json";
import { DiffViewer } from "./DiffViewer";

afterEach(cleanup);

const finding = (id: string, start_line: number) =>
  ({ id, file: "a.ts", start_line, severity: "CRITICAL", dismissed_at: null }) as FindingRecord;

function show(showCards: boolean) {
  render(
    <NextIntlClientProvider locale="en" messages={{ shell: messages }}>
      <DiffViewer
        files={[{ path: "a.ts", additions: 1, deletions: 0, patch: "@@ -0,0 +1 @@\n+const a = 1;" }]}
        findings={{
          items: [finding("inline", 1), finding("outside", 99)],
          showCards,
          renderCard: (f) => <div>card {f.id}</div>,
        }}
      />
    </NextIntlClientProvider>,
  );
}

describe("DiffViewer findings", () => {
  it("shows the line label, the file dot and a block for findings outside the patch", () => {
    show(true);
    expect(screen.getByText("blocker")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Has review findings" })).toBeInTheDocument();
    expect(screen.getByText("card inline")).toBeInTheDocument();
    expect(screen.getByText("Findings outside this diff")).toBeInTheDocument();
    expect(screen.getByText("card outside")).toBeInTheDocument();
  });

  it("hides the cards but keeps the markers", () => {
    show(false);
    expect(screen.queryByText(/^card /)).not.toBeInTheDocument();
    expect(screen.getByText("blocker")).toBeInTheDocument();
  });
});
