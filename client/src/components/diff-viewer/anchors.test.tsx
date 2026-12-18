import { describe, it, expect, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { DiffViewer } from "./DiffViewer";
import { makeFile, renderWithIntl } from "./test-utils";

describe("diff-viewer anchors", () => {
  it("exposes data-file-path, data-new-line and aria-current", () => {
    const { container } = renderWithIntl(
      <DiffViewer
        files={[makeFile()]}
        annotationsFor={() => ({ lineCurrent: (ln) => ln.newNo === 11 && ln.kind === "add" })}
      />,
    );
    const header = container.querySelector('[data-file-path="src/a.ts"]') as HTMLElement;
    expect(header.tabIndex).toBe(-1);
    expect(container.querySelector('[data-new-line="11"][aria-current="location"]')).not.toBeNull();
    expect(container.querySelectorAll("[aria-current]")).toHaveLength(1);
  });

  it("supports controlled open state", () => {
    const onChange = vi.fn();
    const { container } = renderWithIntl(
      <DiffViewer files={[makeFile()]} fileOpen={{ "src/a.ts": false }} onFileOpenChange={onChange} />,
    );
    expect(container.querySelector("[data-new-line]")).toBeNull();
    fireEvent.click(container.querySelector("[data-file-path]")!);
    expect(onChange).toHaveBeenCalledWith("src/a.ts", true);
  });
});
