import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { Skill } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import { ConfigTab } from "./ConfigTab";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

const SKILL: Skill = {
  id: "sk1",
  name: "uncovered-branches",
  description: "Flag new branches that no test covers.",
  type: "rubric",
  source: "manual",
  body: "# Uncovered branches",
  enabled: true,
  version: 3,
};

const fetchMock = vi.fn();

afterEach(() => {
  cleanup();
  push.mockClear();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function renderTab() {
  return renderWithProviders(
    <ToastProvider>
      <ConfigTab skill={SKILL} />
    </ToastProvider>,
  );
}

function getSaveButton() {
  return screen.getByRole("button", { name: /Save skill/ });
}

describe("Skill ConfigTab", () => {
  it("shows the directive hint under the description", () => {
    renderTab();

    expect(
      screen.getByText("Write it as a directive — what the reviewer must do, e.g. “Flag new branches that no test covers.”"),
    ).toBeInTheDocument();
    expect(screen.getByText("Sent to the model with the name and description. Text only — never executed.")).toBeInTheDocument();
    expect(screen.getByText(/Saving a changed body creates/)).toHaveTextContent("Saving a changed body creates v4");
    expect(screen.getByText("v4", { selector: "b" })).toBeInTheDocument();
  });

  it("keeps Save disabled until a field changes, and Cancel resets it", () => {
    renderTab();

    expect(getSaveButton()).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "branch-coverage" } });

    expect(getSaveButton()).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByLabelText("Name")).toHaveValue("uncovered-branches");
    expect(getSaveButton()).toBeDisabled();
  });

  it("disables Save and shows an error when a required field is cleared", () => {
    renderTab();

    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "  " } });

    expect(getSaveButton()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a description.");
  });

  it("sends only the changed fields", async () => {
    fetchMock.mockImplementation(async () => {
      return new Response(JSON.stringify({ ...SKILL, body: "# New", version: 4 }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderTab();

    fireEvent.change(screen.getByDisplayValue("# Uncovered branches"), { target: { value: "# New" } });
    fireEvent.click(getSaveButton());

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toMatch(/\/skills\/sk1$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({ body: "# New" });
  });
});
