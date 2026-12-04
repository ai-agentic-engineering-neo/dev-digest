import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { FileCard } from "../FileCard";
import { makeApi, makeFile, renderWithIntl, shell } from "../test-utils";

afterEach(cleanup);

const ADD = "Add a comment on this line";

/** Hover the row containing `text`, click its "+", return the textarea. */
function openComposer(text: string) {
  const row = screen.getByText(text).closest("div")!.parentElement!;
  fireEvent.mouseEnter(row);
  fireEvent.click(screen.getByRole("button", { name: ADD }));
  return screen.getByPlaceholderText(shell.diffViewer.commentPlaceholder);
}

async function submitAs(text: string, expected: { line: number; side: "LEFT" | "RIGHT" }) {
  const api = makeApi();
  renderWithIntl(<FileCard file={makeFile()} commenting={api} />);
  fireEvent.change(openComposer(text), { target: { value: "hello" } });
  fireEvent.click(screen.getByRole("button", { name: shell.diffViewer.post }));
  await waitFor(() =>
    expect(api.onSubmit).toHaveBeenCalledWith({ path: "src/a.ts", body: "hello", ...expected }),
  );
}

describe("inline composer (characterization)", () => {
  it("has no '+' affordance when canComment is false", () => {
    renderWithIntl(<FileCard file={makeFile()} commenting={makeApi({ canComment: false })} />);
    fireEvent.mouseEnter(screen.getByText("added").closest("div")!.parentElement!);
    expect(screen.queryByRole("button", { name: ADD })).not.toBeInTheDocument();
  });

  it("submits RIGHT/newNo for an added line", () => submitAs("added", { line: 11, side: "RIGHT" }));
  it("submits RIGHT/newNo for a context line", () => submitAs("tail", { line: 12, side: "RIGHT" }));
  it("submits LEFT/oldNo for a deleted line", () => submitAs("removed", { line: 11, side: "LEFT" }));

  it("closes on cancel without submitting", () => {
    const api = makeApi();
    renderWithIntl(<FileCard file={makeFile()} commenting={api} />);
    openComposer("added");
    fireEvent.click(screen.getByRole("button", { name: shell.diffViewer.cancel }));
    expect(screen.queryByPlaceholderText(shell.diffViewer.commentPlaceholder)).not.toBeInTheDocument();
    expect(api.onSubmit).not.toHaveBeenCalled();
  });

  it("disables post and cancel while posting", () => {
    renderWithIntl(<FileCard file={makeFile()} commenting={makeApi({ posting: true })} />);
    fireEvent.change(openComposer("added"), { target: { value: "x" } });
    expect(screen.getByRole("button", { name: shell.diffViewer.cancel })).toBeDisabled();
    expect(screen.getByRole("button", { name: new RegExp(shell.diffViewer.post) })).toBeDisabled();
  });

  it("keeps the draft open when the submit fails", async () => {
    const api = makeApi({ onSubmit: vi.fn().mockRejectedValue(new Error("boom")) });
    renderWithIntl(<FileCard file={makeFile()} commenting={api} />);
    const ta = openComposer("added");
    fireEvent.change(ta, { target: { value: "draft" } });
    fireEvent.click(screen.getByRole("button", { name: shell.diffViewer.post }));
    await waitFor(() => expect(api.onSubmit).toHaveBeenCalled());
    expect(screen.getByPlaceholderText(shell.diffViewer.commentPlaceholder)).toHaveValue("draft");
  });
});
