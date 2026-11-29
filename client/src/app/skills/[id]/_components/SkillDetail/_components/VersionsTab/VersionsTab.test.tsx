import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { makeSkill } from "@/test/skill-fixtures";
import { mockApi, renderWithProviders } from "@/test/render";
import { VersionsTab } from "./VersionsTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SKILL = makeSkill({ version: 2, body: "keep\nnew line" });
const VERSIONS = [
  { version: 2, body: SKILL.body, note: "Edited", created_at: "2026-11-29T10:00:00Z" },
  { version: 1, body: "keep\nold line", note: "Initial version", created_at: "2026-11-28T12:00:00Z" },
];

const api = () =>
  mockApi({
    "GET /skills/sk1/versions": () => ({ body: VERSIONS }),
    "POST /skills/sk1/versions/1/restore": () => ({ body: { ...SKILL, version: 3 } }),
  });

describe("VersionsTab", () => {
  it("lists versions and diffs an old one against the current body", async () => {
    api();
    renderWithProviders(<VersionsTab skill={SKILL} />);
    expect(await screen.findByRole("heading", { name: "Version history" })).toBeInTheDocument();
    expect(screen.getByText("2 versions")).toBeInTheDocument();
    const [current, first] = screen.getAllByRole("listitem");
    expect(within(current!).getByText("Current")).toBeInTheDocument();
    expect(within(current!).queryByRole("button")).not.toBeInTheDocument();
    expect(current).toHaveAttribute("aria-current", "true");
    expect(within(first!).getByText("Initial version")).toBeInTheDocument();
    expect(within(first!).getByText("2026-11-28")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Diff v1" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("old line").parentElement).toHaveAttribute("data-diff", "del");
    expect(within(dialog).getByText("new line").parentElement).toHaveAttribute("data-diff", "add");
  });

  it("restores only after confirmation", async () => {
    const http = api();
    renderWithProviders(<VersionsTab skill={SKILL} />);
    fireEvent.click(await screen.findByRole("button", { name: "Restore v1" }));
    const path = "/skills/sk1/versions/1/restore";
    expect(http.sent("POST", path)).toHaveLength(0);

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Restore" }));
    expect(await screen.findByText("Restored v1 as a new version")).toBeInTheDocument();
    expect(http.sent("POST", path)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
