import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { SkillsHome } from "../SkillsHome";
import { SkillsLayout } from "./SkillsLayout";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
// The app frame needs repo context and global shortcuts; it is not under test.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SkillsLayout", () => {
  it("opens its one import dialog from the empty pane", async () => {
    mockApi({ "GET /skills": () => ({ body: [] }) });
    renderWithProviders(
      <SkillsLayout>
        <SkillsHome />
      </SkillsLayout>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Import from file" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
