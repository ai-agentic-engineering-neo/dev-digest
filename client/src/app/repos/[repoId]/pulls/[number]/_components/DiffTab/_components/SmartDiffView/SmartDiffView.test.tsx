import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../../../messages/en/shell.json";
import { SmartDiffView } from "./SmartDiffView";

afterEach(cleanup);

const file = (path: string) => ({ path, additions: 1, deletions: 0, patch: null });

describe("SmartDiffView", () => {
  it("keeps the given group order and routes counts / open state to each role", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
        <SmartDiffView
          groups={[
            { role: "core", files: [file("src/a.ts")] },
            { role: "tests", files: [file("src/a.test.ts")] },
            { role: "wiring", files: [] },
            { role: "docs", files: [file("README.md")] },
            { role: "boilerplate", files: [] },
          ]}
          openCounts={{ core: 0, tests: 2, wiring: 0, docs: 0, boilerplate: 0 }}
          openGroups={new Set(["tests"])}
          onToggleGroup={vi.fn()}
          fileOpen={{}}
          onFileOpenChange={vi.fn()}
          onSetAllFiles={vi.fn()}
          annotationsFor={() => undefined}
          headerExtraFor={() => null}
        />
      </NextIntlClientProvider>,
    );
    const regions = within(screen.getByRole("list", { name: "Smart Diff · grouped by role" })).getAllByRole("region");
    expect(regions.map((r) => r.getAttribute("aria-label"))).toEqual(["Core", "Tests", "Wiring", "Docs", "Boilerplate"]);
    expect(within(regions[1]!).getByLabelText("2 open findings")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Toggle Tests" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Toggle Core" })).toHaveAttribute("aria-expanded", "false");
  });
});
