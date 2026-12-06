import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import type { Skill } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { RepoProvider } from "@/lib/repo-context";
import { SkillDetail } from "./SkillDetail";

vi.mock("next/navigation", () => ({
  usePathname: () => "/skills",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const SKILL = {
  id: "sk1",
  name: "pr-quality-rubric",
  description: "Scores PR quality",
  type: "rubric",
  body: "Be strict.",
  enabled: true,
  version: 1,
} as Skill;

describe("SkillDetail — Context tab (M5)", () => {
  it("lists attached documents, notes inheritance and shows how they serialize", async () => {
    mockApi((_method, path) => {
      if (path === "/skills/sk1") return SKILL;
      if (path === "/repos") return [{ id: "r1", full_name: "o/r1" }];
      if (path === "/repos/r1/context") {
        return {
          documents: [{ path: "docs/a.md", type: "doc", title: "A", size_bytes: 40, tokens: 10, used_by: [], used_by_count: 0 }],
          truncated: false,
          reason: null,
          globs: ["docs"],
        };
      }
      if (path === "/skills/sk1/context") return { repo_id: "r1", paths: ["docs/a.md"] };
      return undefined;
    });
    renderWithProviders(
      <RepoProvider>
        <SkillDetail id="sk1" tab="context" onTab={() => {}} />
      </RepoProvider>,
    );
    expect(await screen.findByText("Project context to use — 1 attached")).toBeInTheDocument();
    expect(screen.getByText(/inherits these documents/)).toBeInTheDocument();
    expect(screen.queryByText(/arrives in M5/)).not.toBeInTheDocument();
    expect(screen.getByText("Serializes as")).toBeInTheDocument();
    expect(document.querySelector("pre")?.textContent).toBe("## Project context\n- docs/a.md");
  });
});
