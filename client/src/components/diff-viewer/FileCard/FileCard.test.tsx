import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { FileCard } from "./FileCard";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import { makeApi, makeComment, makeFile, renderWithIntl, shell } from "../test-utils";

afterEach(cleanup);

const header = () => screen.getByText("src/a.ts");

describe("FileCard (characterization)", () => {
  it("auto-expands at the threshold and collapses above it", () => {
    renderWithIntl(<FileCard file={makeFile({ additions: AUTO_EXPAND_MAX_LINES, deletions: 0 })} />);
    expect(screen.getByText("added")).toBeInTheDocument();
    cleanup();
    renderWithIntl(<FileCard file={makeFile({ additions: AUTO_EXPAND_MAX_LINES, deletions: 1 })} />);
    expect(screen.queryByText("added")).not.toBeInTheDocument();
  });

  it("toggles the body on header click", () => {
    renderWithIntl(<FileCard file={makeFile()} />);
    fireEvent.click(header());
    expect(screen.queryByText("added")).not.toBeInTheDocument();
    fireEvent.click(header());
    expect(screen.getByText("added")).toBeInTheDocument();
  });

  it("shows the no-diff text when the patch is empty", () => {
    renderWithIntl(<FileCard file={makeFile({ patch: null })} />);
    expect(screen.getByText(shell.diffViewer.noDiffText)).toBeInTheDocument();
  });

  it("shows the comment count for this file only", () => {
    const api = makeApi({
      comments: [makeComment({ id: 1 }), makeComment({ id: 2, path: "other.ts" }), makeComment({ id: 3, in_reply_to_id: 1 })],
    });
    renderWithIntl(<FileCard file={makeFile()} commenting={api} />);
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("renders threads on RIGHT (new) and LEFT (old) lines", () => {
    const api = makeApi({
      comments: [
        makeComment({ id: 1, line: 11, side: "RIGHT", body: "right-note" }),
        makeComment({ id: 2, line: 11, side: "LEFT", body: "left-note" }),
      ],
    });
    renderWithIntl(<FileCard file={makeFile()} commenting={api} />);
    expect(screen.getByText("right-note")).toBeInTheDocument();
    expect(screen.getByText("left-note")).toBeInTheDocument();
  });

  it("shows outdated comments only with showComments", () => {
    const comments = [makeComment({ id: 1, line: null, body: "stale-note" })];
    renderWithIntl(<FileCard file={makeFile()} commenting={makeApi({ comments, showComments: true })} />);
    expect(screen.getByText("stale-note")).toBeInTheDocument();
    cleanup();
    renderWithIntl(<FileCard file={makeFile()} commenting={makeApi({ comments, showComments: false })} />);
    expect(screen.queryByText("stale-note")).not.toBeInTheDocument();
  });
});
