import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { SkillSummary } from "@devdigest/shared";
import { SkillCard } from "./SkillCard";

const SKILL: SkillSummary = {
  id: "sk1",
  name: "uncovered-branches",
  description: "Flag new branches that no test covers.",
  type: "rubric",
  source: "manual",
  body: "# Uncovered branches",
  enabled: true,
  version: 2,
  agent_count: 3,
};

const fetchMock = vi.fn();

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function stubFetch() {
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    const patch = JSON.parse(String(init?.body ?? "{}"));

    return new Response(JSON.stringify({ ...SKILL, ...patch }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
}

describe("SkillCard", () => {
  it("renders the name, type, description, source and agent count", () => {
    renderWithProviders(<SkillCard skill={SKILL} onOpen={() => {}} />);

    expect(screen.getByText("uncovered-branches")).toBeInTheDocument();
    expect(screen.getByText("rubric")).toBeInTheDocument();
    expect(screen.getByText("Flag new branches that no test covers.")).toBeInTheDocument();
    expect(screen.getByText("Manual")).toBeInTheDocument();
    expect(screen.getByText("3 agents")).toBeInTheDocument();
  });

  it("uses the singular for one agent", () => {
    renderWithProviders(<SkillCard skill={{ ...SKILL, agent_count: 1 }} onOpen={() => {}} />);

    expect(screen.getByText("1 agent")).toBeInTheDocument();
  });

  it("toggles enabled through the API without opening the skill", async () => {
    stubFetch();
    const onOpen = vi.fn();
    renderWithProviders(<SkillCard skill={SKILL} onOpen={onOpen} />);

    fireEvent.click(screen.getByRole("switch", { name: "Enable uncovered-branches" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toMatch(/\/skills\/sk1$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({ enabled: false });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("opens the skill from its name button, marked as current when active", () => {
    const onOpen = vi.fn();
    renderWithProviders(<SkillCard skill={SKILL} isActive onOpen={onOpen} />);

    const openButton = screen.getByRole("button", { name: "uncovered-branches" });
    fireEvent.click(openButton);

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(openButton).toHaveAttribute("aria-current", "true");
  });

  it("asks to review an imported skill that is still disabled", () => {
    renderWithProviders(<SkillCard skill={{ ...SKILL, source: "imported_file", enabled: false }} onOpen={() => {}} />);

    expect(screen.getByText("review before enabling")).toBeInTheDocument();
    expect(screen.getByText("Imported file")).toBeInTheDocument();
  });
});
