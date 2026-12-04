import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/skills.json";
import { PreviewTab } from "./PreviewTab";

afterEach(cleanup);

describe("PreviewTab", () => {
  it("renders the skill as the prompt block the agent receives", () => {
    const skill = {
      id: "sk1",
      name: "edge-cases",
      description: "Flag missing corner cases.",
      body: "## Check\n- empty input",
      enabled: false,
    } as Skill;
    render(
      <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
        <PreviewTab skill={skill} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("heading", { name: "Skill: edge-cases" })).toBeInTheDocument();
    expect(screen.getByText("Flag missing corner cases.")).toBeInTheDocument();
    expect(screen.getByText("empty input")).toBeInTheDocument();
    expect(screen.getByText(/disabled/)).toBeInTheDocument();
  });
});
