import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import type { ConventionCandidate } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import { ConventionCard } from "./ConventionCard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CONVENTION: ConventionCandidate = {
  id: "c1",
  rule: "Use named exports",
  category: "modules",
  evidence_path: "src/a.ts",
  evidence_snippet: "export const a = 1;",
  start_line: 3,
  end_line: 5,
  evidence_sha: "abc123",
  confidence: 0.6,
  status: "pending",
  accepted: false,
};
const REPO = { full_name: "acme/api", default_branch: "main" };
const button = (name: string) => screen.getByRole("button", { name });
const editor = () => screen.getByRole("textbox", { name: "Convention rule" });

function setup(patch: Partial<ConventionCandidate> = {}) {
  const onUpdate = vi.fn();
  renderWithProviders(
    <ConventionCard convention={{ ...CONVENTION, ...patch }} repo={REPO} onUpdate={onUpdate} />,
  );
  return onUpdate;
}

describe("ConventionCard", () => {
  it("shows the rule with its evidence pinned to the scanned commit", () => {
    setup();
    expect(screen.getByText("Use named exports")).toBeInTheDocument();
    expect(screen.getByText("modules")).toBeInTheDocument();
    expect(screen.getByText("export const a = 1;")).toBeInTheDocument();
    expect(screen.getByText("60% confidence")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "src/a.ts:3-5" })).toHaveAttribute(
      "href",
      "https://github.com/acme/api/blob/abc123/src/a.ts#L3-L5",
    );
    expect(screen.queryByText("Accepted")).not.toBeInTheDocument();
  });

  it("links to the default branch when the commit is unknown", () => {
    setup({ evidence_sha: null, end_line: 3 });
    expect(screen.getByRole("link", { name: "src/a.ts:3" })).toHaveAttribute(
      "href",
      "https://github.com/acme/api/blob/main/src/a.ts#L3",
    );
  });

  it("copies the path with its lines", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    setup();
    fireEvent.click(button("Copy path"));
    expect(writeText).toHaveBeenCalledWith("src/a.ts:3-5");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("stays quiet when the browser refuses to copy", async () => {
    const writeText = vi.fn(() => Promise.reject(new Error("denied")));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    setup();
    fireEvent.click(button("Copy path"));
    // An unhandled rejection surfaces after a macrotask and fails the run.
    await new Promise((resolve) => setTimeout(resolve));
    expect(button("Copy path")).toBeInTheDocument();
  });

  it("accepts and rejects a pending convention", () => {
    const onUpdate = setup();
    fireEvent.click(button("Accept"));
    fireEvent.click(button("Reject"));
    expect(onUpdate.mock.calls).toEqual([[{ status: "accepted" }], [{ status: "rejected" }]]);
  });

  it.each([
    ["accepted", "Accept", "Accepted"],
    ["rejected", "Reject", "Rejected"],
  ] as const)("marks a %s convention and takes it back on a second click", (status, name, badge) => {
    const onUpdate = setup({ status, accepted: status === "accepted" });
    expect(screen.getByText(badge)).toBeInTheDocument();
    expect(button(name)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button(name));
    expect(onUpdate).toHaveBeenCalledWith({ status: "pending" });
  });

  it("saves a trimmed rule and refuses an empty one", () => {
    const onUpdate = setup();
    fireEvent.click(button("Edit rule"));
    expect(editor()).toHaveFocus();
    fireEvent.change(editor(), { target: { value: "   " } });
    expect(button("Save")).toBeDisabled();
    fireEvent.change(editor(), { target: { value: "  Prefer named exports " } });
    fireEvent.click(button("Save"));
    expect(onUpdate).toHaveBeenCalledWith({ rule: "Prefer named exports" });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("cancels an edit on Escape without saving", () => {
    const onUpdate = setup();
    fireEvent.click(button("Edit rule"));
    fireEvent.change(editor(), { target: { value: "draft" } });
    const notPrevented = fireEvent.keyDown(editor(), { key: "Escape" });
    expect(notPrevented).toBe(false);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("Use named exports")).toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
