import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import { OrderToggle, type DiffOrder } from "./OrderToggle";

afterEach(cleanup);

function renderToggle(value: DiffOrder, smartDisabled = false) {
  const onChange = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview }}>
      <OrderToggle value={value} onChange={onChange} smartDisabled={smartDisabled} />
    </NextIntlClientProvider>,
  );
  return onChange;
}

describe("OrderToggle", () => {
  it("presses the rendered order and switches back to Smart from Original", () => {
    const onChange = renderToggle("original");
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Smart order" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Smart order" }));
    expect(onChange).toHaveBeenCalledWith("smart");
  });

  it("a disabled Smart option never fires; Original stays clickable", () => {
    const onChange = renderToggle("original", true);
    fireEvent.click(screen.getByRole("button", { name: "Smart order" }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(onChange).toHaveBeenCalledWith("original");
  });
});
