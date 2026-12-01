import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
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
    // The reply is held, so the pending state is observed before the failure arrives.
    let fail = () => {};
    const reply = new Promise<ApiReply>((resolve) => {
      fail = () => resolve({ status: 500, body: { error: { code: "internal", message: "Boom" } } });
    });
    const http = mockApi({ "DELETE /agents/ag1": () => reply });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderWithProviders(<DeleteAgentBlock agent={{ id: "ag1", name: "Mentor" } as Agent} />);

    const button = screen.getByRole("button", { name: "Delete" });
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(http.sent("DELETE", "/agents/ag1")).toHaveLength(1);
    fail();
    // Enabled again only once the failed request has settled.
    await waitFor(() => expect(button).toBeEnabled());
    expect(replace).not.toHaveBeenCalled();
  });
});
