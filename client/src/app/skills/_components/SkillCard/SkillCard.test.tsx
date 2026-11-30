import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { SkillCard } from "./SkillCard";

afterEach(cleanup);

const SKILL: Skill = {
  id: "s1",
  name: "corner-cases",
  description: "Use when reviewing tests.",
  type: "rubric",
  source: "manual",
  body: "# Rule",
  enabled: true,
  version: 1,
};

describe("SkillCard", () => {
  it("toggling does not open the preview; clicking the card does", () => {
    const onClick = vi.fn();
    const onToggle = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
        <SkillCard skill={SKILL} onClick={onClick} onToggle={onToggle} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("switch", { name: "Enable corner-cases" }));
    expect(onToggle).toHaveBeenCalledWith(false);
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "corner-cases" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByText("rubric")).toBeInTheDocument();
  });
});
