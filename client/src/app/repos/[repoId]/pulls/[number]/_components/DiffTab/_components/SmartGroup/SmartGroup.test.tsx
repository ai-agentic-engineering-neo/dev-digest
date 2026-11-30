import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../../../messages/en/prReview.json";
import { SmartGroup } from "./SmartGroup";

afterEach(cleanup);

type Props = React.ComponentProps<typeof SmartGroup>;

function group(props: Partial<Props> = {}) {
  return (
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <SmartGroup
        label="Docs"
        hint="Documentation and licensing"
        color="var(--role-docs)"
        filesCount={2}
        findingFiles={1}
        open={false}
        onToggle={() => {}}
        {...props}
      >
        <div>file list</div>
      </SmartGroup>
    </NextIntlClientProvider>
  );
}

describe("SmartGroup", () => {
  it("is controlled: asks to toggle on click and follows `open`", () => {
    const onToggle = vi.fn();
    const view = render(group({ onToggle }));
    const header = screen.getByRole("button", { name: /Docs/ });
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("file list")).not.toBeInTheDocument();

    fireEvent.click(header);
    expect(onToggle).toHaveBeenCalledTimes(1);
    // The parent has not changed `open`, so nothing changes here.
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("file list")).not.toBeInTheDocument();

    view.rerender(group({ onToggle, open: true }));
    expect(screen.getByRole("button", { name: /Docs/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("file list")).toBeInTheDocument();

    view.rerender(group({ onToggle, open: false }));
    expect(screen.queryByText("file list")).not.toBeInTheDocument();
  });

  it("shows the role square, the explanation and a red counter before the file count", () => {
    render(group());
    const header = screen.getByRole("button", { name: /Docs/ });
    const findings = screen.getByTitle("Files with findings: 1");
    const files = screen.getByText("2 files");

    expect(header).toHaveTextContent("Documentation and licensing");
    expect(header.querySelector('[style*="var(--role-docs)"]')).toBeInTheDocument();
    expect(findings).toHaveTextContent("1");
    expect(findings.querySelector('[style*="var(--crit)"]')).toBeInTheDocument();
    expect(findings.compareDocumentPosition(files)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows no counter without files with findings", () => {
    render(group({ findingFiles: 0 }));

    expect(screen.queryByTitle(/Files with findings/)).not.toBeInTheDocument();
    expect(screen.getByText("2 files")).toBeInTheDocument();
  });
});
