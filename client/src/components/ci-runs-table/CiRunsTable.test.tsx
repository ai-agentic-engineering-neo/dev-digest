import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { CiRunsTable } from "./CiRunsTable";
import { ciRun } from "./fixtures";

describe("CiRunsTable", () => {
  it("shows every column; status and verdict are separate cells; the Actions link opens safely", () => {
    renderWithProviders(<CiRunsTable runs={[ciRun()]} />);
    for (const name of [
      "Timestamp",
      "Pull request",
      "Repository",
      "Agent",
      "Verdict",
      "Findings",
      "Cost",
      "Duration",
      "Status",
      "Actions",
    ]) {
      expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
    }
    const row = screen.getAllByRole("row")[1]!;
    expect(within(row).getByRole("link", { name: /#12/ })).toHaveAttribute("href", "/repos/r1/pulls/12");
    expect(within(row).getByText("acme/api")).toBeInTheDocument();
    expect(within(row).getByText("Request changes")).toBeInTheDocument();
    expect(within(row).getByText("Completed")).toBeInTheDocument();
    expect(within(row).getByText("1 critical · 2 warning · 0 suggestion")).toBeInTheDocument();
    expect(within(row).getByText("1m 12s")).toBeInTheDocument();
    const actions = within(row).getByRole("link", { name: "Actions ↗" });
    expect(actions).toHaveAttribute("target", "_blank");
    expect(actions.getAttribute("rel")).toContain("noopener");
  });

  it("renders no link for a non-GitHub URL and no PR link when the repo is not imported", () => {
    renderWithProviders(
      <CiRunsTable hideAgent runs={[ciRun({ github_url: "https://evil.example/x", repo_id: null, pr_title: null })]} />,
    );
    expect(screen.queryByRole("link", { name: "Actions ↗" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /#12/ })).not.toBeInTheDocument();
    expect(screen.getByText("#12")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Agent" })).not.toBeInTheDocument();
  });

  it("a failed run shows its reason and dashes for verdict, findings, cost and duration", () => {
    renderWithProviders(
      <CiRunsTable
        runs={[
          ciRun({
            status: "failed",
            reason: "no_artifact",
            verdict: null,
            critical: null,
            warning: null,
            suggestion: null,
            cost_usd: null,
            duration_ms: null,
            findings_count: null,
          }),
        ]}
      />,
    );
    const row = screen.getAllByRole("row")[1]!;
    expect(within(row).getByText("Failed")).toBeInTheDocument();
    expect(within(row).getByText("No result artifact was uploaded")).toBeInTheDocument();
    // verdict, findings, cost, duration
    expect(within(row).getAllByText("—")).toHaveLength(4);
  });
});
