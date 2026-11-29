import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import { makeSkill } from "@/test/skill-fixtures";
import { mockApi, renderWithProviders } from "@/test/render";
import { DeleteSkillSection } from "./DeleteSkillSection";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("DeleteSkillSection", () => {
  it("sends nothing when the confirmation is cancelled", () => {
    const http = mockApi({});
    renderWithProviders(<DeleteSkillSection skill={makeSkill()} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete skill" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(http.requests).toHaveLength(0);
  });
});
