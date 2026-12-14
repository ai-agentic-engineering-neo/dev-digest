import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Conflict } from "@devdigest/shared";
import messages from "../../../../../../../../../messages/en/runs.json";
import { Disagreements } from "./Disagreements";

afterEach(cleanup);

const take = (run_id: string, persona: string, verdict: Conflict["takes"][number]["verdict"], note = "") => ({
  run_id,
  agent_id: run_id,
  persona,
  verdict,
  note,
});

const CONFLICT: Conflict = {
  key: "k1",
  file: "src/a.ts",
  line: 10,
  title: "Null deref",
  conflict: true,
  takes: [
    take("r1", "Security", "CRITICAL", "Null deref"),
    take("r2", "Style", "ignored"),
    take("r3", "Perf", "did_not_run"),
    take("r4", "Docs", "pending"),
  ],
};
const AGREED: Conflict = {
  key: "k2",
  file: "src/b.ts",
  line: 3,
  title: "Unused import",
  conflict: false,
  takes: [take("r1", "Security", "WARNING", "Unused import"), take("r2", "Style", "WARNING", "Unused import")],
};

function renderIt(conflicts: Conflict[], agentCount = 4) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <Disagreements conflicts={conflicts} agentCount={agentCount} />
    </NextIntlClientProvider>,
  );
}

describe("Disagreements", () => {
  it("shows one take per agent: severity and title, did not flag, did not run, pending", () => {
    renderIt([CONFLICT]);
    // Each agent's stance reads as text; "did not flag" has no reason attached.
    expect(screen.getByText("src/a.ts:10")).toBeInTheDocument();
    expect(screen.getByText(/CRITICAL — Null deref/)).toBeInTheDocument();
    expect(screen.getByText(/did not flag/)).toBeInTheDocument();
    expect(screen.getByText(/did not run/)).toBeInTheDocument();
    expect(screen.getByText(/pending/)).toBeInTheDocument();
  });

  it("filters to conflict locations only while the toggle is on", () => {
    renderIt([CONFLICT, AGREED]);
    // On by default: only the disagreement. Off: every location.
    expect(screen.queryByText("src/b.ts:3")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Show only conflicts" }));
    expect(screen.getByText("src/b.ts:3")).toBeInTheDocument();
    expect(screen.getByText("src/a.ts:10")).toBeInTheDocument();
  });

  it("says the agents agree when there is no conflict", () => {
    renderIt([AGREED]);
    // With the toggle on and nothing to show, the agreement message appears.
    expect(screen.getByText("No conflicts — the agents agree on every flagged location.")).toBeInTheDocument();
  });

  it("is hidden for a single agent", () => {
    renderIt([CONFLICT], 1);
    // One agent cannot disagree with itself.
    expect(screen.queryByText("Where agents disagree")).not.toBeInTheDocument();
  });

  it("renders note text without raw HTML", () => {
    const evil: Conflict = { ...CONFLICT, takes: [take("r1", "Security", "CRITICAL", "<img src=x onerror=alert(1)>")] };
    const { container } = renderIt([evil]);
    // Model-written text stays text.
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeInTheDocument();
  });
});
