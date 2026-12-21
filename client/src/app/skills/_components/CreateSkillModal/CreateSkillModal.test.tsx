import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { CreateSkillModal } from "./CreateSkillModal";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

const fetchMock = vi.fn();

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  push.mockClear();
  vi.unstubAllGlobals();
});

describe("CreateSkillModal", () => {
  it("shows field errors linked to their fields on submit and sends nothing", () => {
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<CreateSkillModal onClose={() => {}} />);

    expect(screen.getByRole("combobox", { name: "Type" })).toHaveValue("custom");

    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));

    expect(screen.getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription("Enter a name.");
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveAccessibleDescription("Enter a description.");
    expect(screen.getByRole("textbox", { name: "Skill body" })).toHaveAccessibleDescription("Enter the skill body.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a manual skill and opens it", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      return new Response(JSON.stringify({ id: "sk9", version: 1, enabled: true, ...JSON.parse(String(init?.body)) }), {
        status: 201,
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const onClose = vi.fn();
    renderWithProviders(<CreateSkillModal onClose={onClose} />);

    expect(
      screen.getByText("Write it as a directive — what the reviewer must do, e.g. “Flag new branches that no test covers.”"),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " edge-cases " } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Flag missing edge cases." } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "rubric" } });
    fireEvent.change(screen.getByPlaceholderText(/# Uncovered branches/), { target: { value: "# Edge cases" } });
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/skills/sk9?tab=config");
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toMatch(/\/skills$/);
    expect(JSON.parse(String(init.body))).toEqual({
      name: "edge-cases",
      description: "Flag missing edge cases.",
      type: "rubric",
      body: "# Edge cases",
      source: "manual",
    });
    expect(onClose).toHaveBeenCalled();
  });
});
