import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { mockFetch } from "@/test/fetch-mock";

// The shell needs the router, repo context and theme; the view is what is under test.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { SkillsListView } from "./SkillsListView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const skill = (over: Partial<Skill>): Skill => ({
  id: "s1",
  name: "test-branch-coverage",
  description: "Every new branch needs a test.",
  type: "rubric",
  source: "manual",
  body: "# Branch coverage\nCheck every branch.",
  enabled: true,
  version: 1,
  agent_count: 1,
  ...over,
});

const SKILLS: Skill[] = [
  skill({}),
  skill({ id: "s2", name: "mocking-discipline", description: "Do not mock the unit under test.", type: "convention" }),
];

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ skills: messages }}>
        <ToastProvider>
          <SkillsListView />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("SkillsListView", () => {
  it("lists the workspace skills and filters them by search", async () => {
    mockFetch({ "GET /skills": () => ({ body: SKILLS }) });
    renderView();
    expect(await screen.findByText("test-branch-coverage")).toBeInTheDocument();
    expect(screen.getAllByTestId("skill-card")).toHaveLength(2);

    fireEvent.change(screen.getByLabelText("Search skills…"), { target: { value: "mock" } });
    expect(screen.getAllByTestId("skill-card")).toHaveLength(1);
    expect(screen.getByText("mocking-discipline")).toBeInTheDocument();
  });

  it("shows the empty state when the workspace has no skills", async () => {
    mockFetch({ "GET /skills": () => ({ body: [] }) });
    renderView();
    expect(await screen.findByText("No skills yet")).toBeInTheDocument();
  });

  it("sends the global enabled switch as a PUT", async () => {
    const api = mockFetch({
      "GET /skills": () => ({ body: SKILLS }),
      "PUT /skills/s1": (body) => ({ body: { ...SKILLS[0], ...(body as object) } }),
    });
    renderView();
    fireEvent.click(await screen.findByRole("switch", { name: "Enable test-branch-coverage for all agents" }));
    await waitFor(() => expect(api.writes()).toEqual([{ method: "PUT", path: "/skills/s1", body: { enabled: false } }]));
  });

  it("opens the preview drawer with the body and version history", async () => {
    mockFetch({
      "GET /skills": () => ({ body: SKILLS }),
      "GET /skills/s1/versions": () => ({
        body: [{ skill_id: "s1", version: 1, body: "# Branch coverage", created_at: "2026-11-01T10:00:00Z" }],
      }),
    });
    renderView();
    fireEvent.click(await screen.findByText("test-branch-coverage"));
    const drawer = await screen.findByTestId("skill-preview");
    expect(within(drawer).getByText("Version history")).toBeInTheDocument();
    expect(within(drawer).getByRole("heading", { name: "Branch coverage" })).toBeInTheDocument();
    expect(await within(drawer).findByText(/Nov 1, 2026/)).toBeInTheDocument();
  });

  it("creates a skill from the Add Skill menu", async () => {
    const created = skill({ id: "s3", name: "flaky-tests", description: "Flag sleeps in tests.", body: "No sleep." });
    const api = mockFetch({
      "GET /skills": () => ({ body: SKILLS }),
      "POST /skills": () => ({ status: 201, body: created }),
      "GET /skills/s3/versions": () => ({ body: [] }),
    });
    renderView();
    fireEvent.click(await screen.findByText("Add Skill"));
    fireEvent.click(screen.getByText("Create skill"));

    const editor = screen.getByTestId("skill-editor");
    const save = screen.getByRole("button", { name: "Create skill" });
    expect(save).toBeDisabled();
    fireEvent.change(within(editor).getByLabelText("Name"), { target: { value: "flaky-tests" } });
    fireEvent.change(within(editor).getByLabelText("Description"), { target: { value: "Flag sleeps in tests." } });
    fireEvent.change(within(editor).getByPlaceholderText(/# Rule/), { target: { value: "No sleep." } });
    fireEvent.click(save);

    await waitFor(() =>
      expect(api.writes()).toEqual([
        {
          method: "POST",
          path: "/skills",
          body: { name: "flaky-tests", description: "Flag sleeps in tests.", type: "rubric", body: "No sleep.", source: "manual" },
        },
      ]),
    );
    expect(await screen.findByText('Skill "flaky-tests" created.')).toBeInTheDocument();
  });
});
