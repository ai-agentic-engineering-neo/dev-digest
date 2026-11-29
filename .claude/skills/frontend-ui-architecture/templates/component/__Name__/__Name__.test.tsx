/**
 * __Name__: one user-flow test per behaviour (see the react-testing-library skill).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { __Entity__ } from "@devdigest/shared";
// Adjust the depth to reach client/messages/en (test files are exempt from FUA-I1).
import __ns__ from "../../../../messages/en/__ns__.json";
import common from "../../../../messages/en/common.json";
import { __Name__ } from "./__Name__";

afterEach(cleanup);

function renderWithIntl(ui: React.ReactElement) {
  // Pass EVERY namespace the tree reads (client INSIGHTS: RunCostBadge needs `common`).
  return render(
    <NextIntlClientProvider locale="en" messages={{ __ns__, common }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

const item = (o: Partial<__Entity__>): __Entity__ =>
  ({ id: "1", title: "First", created_at: "2026-11-29T10:00:00.000Z", ...o }) as __Entity__;

describe("__Name__", () => {
  it("lists items newest first and reports the clicked one", () => {
    const onSelect = vi.fn();
    renderWithIntl(
      <__Name__
        items={[item({ id: "old", title: "Old", created_at: "2026-01-01T00:00:00.000Z" }), item({ id: "new", title: "New" })]}
        onSelect={onSelect}
      />,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons[0]).toHaveTextContent("New");
    fireEvent.click(buttons[0]!);
    expect(onSelect).toHaveBeenCalledWith("new");
  });

  it("shows the empty state", () => {
    renderWithIntl(<__Name__ items={[]} onSelect={() => {}} />);
    expect(screen.getByText(__ns__.__name__.empty)).toBeInTheDocument();
  });
});
