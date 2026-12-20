import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { Skill } from "@devdigest/shared";
import { PreviewTab } from "./PreviewTab";

afterEach(cleanup);

const SKILL: Skill = {
  id: "sk1",
  name: "edge-cases",
  description: "Flag missing edge cases.",
  type: "rubric",
  source: "manual",
  body: "# Edge cases\n\n- Empty input",
  enabled: true,
  version: 1,
};

describe("PreviewTab", () => {
  it("renders the body as Markdown", () => {
    renderWithProviders(<PreviewTab skill={SKILL} />);

    expect(screen.getByRole("heading", { name: "Edge cases" })).toBeInTheDocument();
    expect(screen.getByText("Empty input")).toBeInTheDocument();
    expect(screen.getByText("Rendered as the reviewing agent receives it.")).toBeInTheDocument();
  });
});
