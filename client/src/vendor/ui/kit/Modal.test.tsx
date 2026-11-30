import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Modal } from "./Modal";

afterEach(cleanup);

/** A page button behind the dialog, and a re-rendering form inside it. */
function Harness({ onClose }: { onClose: () => void }) {
  const [value, setValue] = React.useState("");
  return (
    <>
      <button>behind</button>
      <Modal title="T" onClose={() => onClose()} footer={<button>Save</button>}>
        <input aria-label="field" value={value} onChange={(e) => setValue(e.target.value)} />
      </Modal>
    </>
  );
}

const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey });
const button = (name: string) => screen.getByRole("button", { name });

describe("Modal keyboard handling", () => {
  it("moves focus into the dialog and keeps Tab inside it", () => {
    render(<Harness onClose={() => {}} />);
    expect(screen.getByRole("dialog")).toHaveFocus();

    button("Save").focus();
    tab();
    expect(button("Close")).toHaveFocus();
    tab(true);
    expect(button("Save")).toHaveFocus();

    // Focus that slipped out (e.g. its element became disabled) is pulled back.
    button("behind").focus();
    tab();
    expect(button("Close")).toHaveFocus();
  });

  it("does not take focus back from a field when the parent re-renders", () => {
    render(<Harness onClose={() => {}} />);
    const field = screen.getByLabelText("field");
    field.focus();
    fireEvent.change(field, { target: { value: "abc" } });
    expect(field).toHaveFocus();
  });

  it("closes on Escape and returns focus to what opened it", () => {
    const opener = document.body.appendChild(document.createElement("button"));
    opener.focus();
    const onClose = vi.fn();
    const { unmount } = render(<Harness onClose={onClose} />);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });
});
