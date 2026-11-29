import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../../../messages/en/prReview.json";
import { SmartGroup } from "./SmartGroup";

afterEach(cleanup);

describe("SmartGroup", () => {
  it("shows the counts, starts collapsed and opens on click", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <SmartGroup label="Docs" filesCount={2} findingFiles={1} defaultOpen={false}>
          <div>file list</div>
        </SmartGroup>
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("2 files")).toBeInTheDocument();
    expect(screen.getByTitle("Files with findings: 1")).toHaveTextContent("1");
    expect(screen.queryByText("file list")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("file list")).toBeInTheDocument();
  });
});
