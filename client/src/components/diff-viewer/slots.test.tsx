import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { FileCard } from "./FileCard";
import { DiffViewer } from "./DiffViewer";
import type { FileAnnotations } from "./types";
import { makeApi, makeComment, makeFile, renderWithIntl } from "./test-utils";

afterEach(cleanup);

const onAdded = (ln: { kind: string; text: string }) => ln.kind === "add";

describe("diff-viewer slots (AD6)", () => {
  it("absent slots render identical output", () => {
    const a = renderWithIntl(<FileCard file={makeFile()} />).container.innerHTML;
    cleanup();
    const b = renderWithIntl(
      <FileCard file={makeFile()} annotations={{}} headerExtra={undefined} />,
    ).container.innerHTML;
    expect(b).toBe(a);
  });

  it("renders tone stripe, badge and after-node on the matching row only", () => {
    const annotations: FileAnnotations = {
      lineTone: (ln) => (onAdded(ln) ? "CRITICAL" : undefined),
      lineBadge: (ln) => (onAdded(ln) ? <b>badge-x</b> : null),
      afterLine: (ln) => (onAdded(ln) ? <i>after-x</i> : null),
      bottom: <u>bottom-x</u>,
    };
    renderWithIntl(<FileCard file={makeFile()} annotations={annotations} headerExtra={<em>extra-x</em>} />);
    expect(screen.getAllByText("badge-x")).toHaveLength(1);
    expect(screen.getByText("after-x")).toBeInTheDocument();
    expect(screen.getByText("bottom-x")).toBeInTheDocument();
    expect(screen.getByText("extra-x")).toBeInTheDocument();
    const row = screen.getByText("added").parentElement!;
    expect(row.style.boxShadow).toContain("var(--crit)");
    expect(screen.getByText("removed").parentElement!.style.boxShadow).toBe("");
  });

  it("renders the after-node after comment threads", () => {
    const api = makeApi({ comments: [makeComment({ body: "thread-x" })] });
    renderWithIntl(
      <FileCard file={makeFile()} commenting={api} annotations={{ afterLine: (ln) => (onAdded(ln) ? <i>after-x</i> : null) }} />,
    );
    const thread = screen.getByText("thread-x");
    const after = screen.getByText("after-x");
    expect(thread.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("controlled open", () => {
  it("follows the prop and reports toggles without self-toggling", () => {
    const onOpenChange = vi.fn();
    const ui = (open: boolean) => <FileCard file={makeFile()} open={open} onOpenChange={onOpenChange} />;
    const { rerender } = renderWithIntl(ui(false));
    expect(screen.queryByText("added")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("src/a.ts"));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.queryByText("added")).not.toBeInTheDocument();
    rerender(ui(true));
    expect(screen.getByText("added")).toBeInTheDocument();
  });

  it("uncontrolled open still toggles and notifies", () => {
    const onOpenChange = vi.fn();
    renderWithIntl(<FileCard file={makeFile()} onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByText("src/a.ts"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("added")).not.toBeInTheDocument();
  });
});

describe("DiffViewer slots", () => {
  it("passes per-file annotations and header extras", () => {
    const files = [makeFile({ path: "a.ts" }), makeFile({ path: "b.ts" })];
    renderWithIntl(
      <DiffViewer
        files={files}
        annotationsFor={(f) => (f.path === "a.ts" ? { bottom: <u>bottom-a</u> } : undefined)}
        headerExtraFor={(f) => <em>hx-{f.path}</em>}
      />,
    );
    expect(screen.getByText("bottom-a")).toBeInTheDocument();
    expect(screen.getByText("hx-b.ts")).toBeInTheDocument();
  });
});
