import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { ToastProvider, notify } from "./toast";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const mount = () => render(<ToastProvider>x</ToastProvider>);
const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("toast", () => {
  it("auto-dismisses a plain toast after 4 s", () => {
    mount();
    act(() => notify.success("Saved"));
    // visible at first
    expect(screen.getByText("Saved")).toBeInTheDocument();
    tick(3999);
    // still visible just before 4 s
    expect(screen.getByText("Saved")).toBeInTheDocument();
    tick(1);
    // gone at 4 s
    expect(screen.queryByText("Saved")).toBeNull();
  });

  it("keeps a toast with actions for 10 s, shows the detail, and an action click runs and dismisses", () => {
    const onClick = vi.fn();
    mount();
    act(() => notify.success("Promoted", { detail: "Not synced", actions: [{ label: "Run eval", onClick }] }));
    // detail line is shown
    expect(screen.getByText("Not synced")).toBeInTheDocument();
    tick(9999);
    // still visible just before 10 s
    expect(screen.getByText("Promoted")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run eval" }));
    // the handler ran once
    expect(onClick).toHaveBeenCalledTimes(1);
    // the toast is dismissed
    expect(screen.queryByText("Promoted")).toBeNull();
  });

  it("dismisses a toast with actions at 10 s", () => {
    mount();
    act(() => notify.info("Hello", { actions: [{ label: "Go", onClick: () => {} }] }));
    tick(10000);
    // timed out
    expect(screen.queryByText("Hello")).toBeNull();
  });

  it("honours an explicit durationMs over the defaults", () => {
    mount();
    act(() => notify.error("Boom", { durationMs: 1000, actions: [{ label: "Go", onClick: () => {} }] }));
    tick(1000);
    // the explicit duration wins over the 10 s default for actions
    expect(screen.queryByText("Boom")).toBeNull();
  });
});
