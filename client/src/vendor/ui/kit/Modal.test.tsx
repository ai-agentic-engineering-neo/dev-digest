import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Modal } from "./Modal";

afterEach(cleanup);

function Harness({ children, onClose }: { children?: React.ReactNode; onClose?: () => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && (
        <Modal
          title="Example"
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
          footer={<button>Save</button>}
        >
          {children}
        </Modal>
      )}
    </>
  );
}

const open = () => {
  const opener = screen.getByRole("button", { name: "Open" });
  // jsdom does not focus a button on click.
  opener.focus();
  fireEvent.click(opener);
  return opener;
};
const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement!, { key, ...init });

describe("Modal", () => {
  it("focuses the first control of the body and is named by its title", () => {
    render(
      <Harness>
        <input aria-label="Field" />
      </Harness>,
    );
    open();
    expect(screen.getByRole("textbox", { name: "Field" })).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "Example" })).toBeInTheDocument();
  });

  it("focuses the dialog itself when the body has no control", () => {
    render(<Harness>Text only</Harness>);
    open();
    expect(screen.getByRole("dialog")).toHaveFocus();
  });

  it("leaves an autofocused child focused", () => {
    render(
      <Harness>
        <input aria-label="First" />
        <input aria-label="Second" autoFocus />
      </Harness>,
    );
    open();
    expect(screen.getByRole("textbox", { name: "Second" })).toHaveFocus();
  });

  it("wraps Tab and Shift+Tab inside the dialog", () => {
    render(<Harness />);
    open();
    const close = screen.getByRole("button", { name: "Close" });
    const save = screen.getByRole("button", { name: "Save" });
    press("Tab");
    expect(close).toHaveFocus();
    press("Tab", { shiftKey: true });
    expect(save).toHaveFocus();
    press("Tab");
    expect(close).toHaveFocus();
  });

  it("brings the focus back in after it fell to the page body", () => {
    render(<Harness />);
    open();
    (document.activeElement as HTMLElement).blur();
    press("Tab");
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  });

  it("closes on Escape and returns the focus to the opener", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const opener = open();
    press("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("returns the focus to the opener after the close button", () => {
    render(<Harness />);
    const opener = open();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(opener).toHaveFocus();
  });

  it("ignores an Escape that a child already handled", () => {
    const onClose = vi.fn();
    render(
      <Harness onClose={onClose}>
        <input aria-label="Field" onKeyDown={(e) => e.preventDefault()} />
      </Harness>,
    );
    open();
    press("Escape");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("lets only the topmost dialog answer Escape", () => {
    const below = vi.fn();
    const above = vi.fn();
    render(
      <>
        <Modal title="Below" onClose={below} />
        <Modal title="Above" onClose={above} />
      </>,
    );
    press("Escape");
    expect(above).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });
});
