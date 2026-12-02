import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrFile } from "@/lib/types";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../../../messages/en/shell.json";
import { DiffGroup } from "./DiffGroup";

afterEach(cleanup);

const small: PrFile = { path: "src/small.ts", additions: 2, deletions: 1, patch: "@@ -1,1 +1,2 @@\n a\n+b" };
const big: PrFile = { path: "src/big.ts", additions: 300, deletions: 0, patch: "@@ -1,1 +1,2 @@\n a\n+b" };

function renderGroup(over: Partial<React.ComponentProps<typeof DiffGroup>> = {}) {
  const props = {
    role: "core" as const,
    files: [small, big],
    openFindingFiles: 0,
    open: false,
    onToggle: vi.fn(),
    fileOpen: {},
    onFileOpenChange: vi.fn(),
    onSetAllFiles: vi.fn(),
    annotationsFor: () => undefined,
    headerExtraFor: () => null,
    ...over,
  };
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
      <DiffGroup {...props} />
    </NextIntlClientProvider>,
  );
  return props;
}

describe("DiffGroup ⇕", () => {
  it("offers Expand all while a file is collapsed by the auto-expand threshold, and expands every path", () => {
    const p = renderGroup();
    fireEvent.click(screen.getByRole("button", { name: "Expand all files in Core" }));
    expect(p.onSetAllFiles).toHaveBeenCalledWith(["src/small.ts", "src/big.ts"], true);
  });

  it("offers Collapse all once explicit overrides open every file", () => {
    const p = renderGroup({ fileOpen: { "src/big.ts": true } });
    fireEvent.click(screen.getByRole("button", { name: "Collapse all files in Core" }));
    expect(p.onSetAllFiles).toHaveBeenCalledWith(["src/small.ts", "src/big.ts"], false);
  });

  it("hides the findings counter at 0 and reports the group toggle by role", () => {
    const p = renderGroup();
    expect(screen.queryByLabelText(/open finding/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Toggle Core" }));
    expect(p.onToggle).toHaveBeenCalledWith("core");
  });
});
