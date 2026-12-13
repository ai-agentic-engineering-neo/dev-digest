import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";

vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useRunEvents: () => ({ events: [], running: false }),
}));

import { RunStatus } from "./RunStatus";

afterEach(cleanup);

describe("RunStatus (smoke)", () => {
  it("renders nothing when there are no run ids", () => {
    const { container } = renderWithProviders(<RunStatus runIds={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
