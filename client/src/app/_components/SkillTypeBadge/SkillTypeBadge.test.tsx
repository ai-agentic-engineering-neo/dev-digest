import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { SkillTypeBadge } from "./SkillTypeBadge";

afterEach(cleanup);

describe("SkillTypeBadge", () => {
  it("shows the translated type in its color", () => {
    renderWithProviders(<SkillTypeBadge type="security" />);

    expect(screen.getByText("security")).toHaveStyle({ color: "#ef4444" });
  });
});
