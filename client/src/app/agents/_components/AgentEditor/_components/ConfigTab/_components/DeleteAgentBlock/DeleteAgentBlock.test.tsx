import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { DeleteAgentBlock } from "./DeleteAgentBlock";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("DeleteAgentBlock", () => {
  it("stays on the agent when the delete fails", async () => {
    const http = mockApi({
      "DELETE /agents/ag1": () => ({ status: 500, body: { error: { code: "internal", message: "Boom" } } }),
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderWithProviders(<DeleteAgentBlock agent={{ id: "ag1", name: "Mentor" } as Agent} />);

    const button = screen.getByRole("button", { name: "Delete" });
    fireEvent.click(button);
    await waitFor(() => expect(http.sent("DELETE", "/agents/ag1")).toHaveLength(1));
    await waitFor(() => expect(button).toBeEnabled());
    expect(replace).not.toHaveBeenCalled();
  });
});
