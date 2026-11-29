import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { Donut } from "./Donut";
import { MetricCard } from "./MetricCard";
import { StackedBars } from "./StackedBars";
import { CircularScore } from "../primitives/CircularScore";

afterEach(cleanup);

const SEGMENTS = [
  { label: "bug", value: 12, color: "var(--crit)" },
  { label: "style", value: 3, color: "var(--warn)" },
];

describe("Donut", () => {
  it("keeps the default legend format: prefix + 2 decimals", () => {
    render(<Donut segments={SEGMENTS} />);
    expect(screen.getByText("$12.00")).toBeInTheDocument();
    expect(screen.getByText("$3.00")).toBeInTheDocument();
  });

  it("formats legend values with formatValue", () => {
    render(<Donut segments={SEGMENTS} formatValue={(v) => String(v)} />);
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.queryByText("$12.00")).not.toBeInTheDocument();
  });
});

/** The coloured delta element (the one holding the arrow icon and the number). */
const deltaEl = (text: string) => screen.getByText(text).parentElement!;

describe("MetricCard", () => {
  it("keeps today's delta: absolute value, 2 decimals, a rise is green", () => {
    render(<MetricCard label="RUNS" value={10} delta={-0.5} />);
    expect(deltaEl("0.50").getAttribute("style")).toContain("var(--crit)");
    cleanup();
    render(<MetricCard label="RUNS" value={10} delta={0.5} />);
    expect(deltaEl("0.50").getAttribute("style")).toContain("var(--ok)");
  });

  it("with deltaGood='down' colours a decrease green and an increase red", () => {
    render(<MetricCard label="COST" value="$0.04" delta={-0.01} deltaGood="down" />);
    expect(deltaEl("0.01").getAttribute("style")).toContain("var(--ok)");
    cleanup();
    render(<MetricCard label="COST" value="$0.04" delta={0.01} deltaGood="down" />);
    expect(deltaEl("0.01").getAttribute("style")).toContain("var(--crit)");
  });

  it("renders the delta through formatDelta with the signed value", () => {
    render(<MetricCard label="COST" value="$0.04" delta={-0.01} formatDelta={(d) => `${d < 0 ? "-" : "+"}$${Math.abs(d)}`} />);
    expect(screen.getByText("-$0.01")).toBeInTheDocument();
  });

  it("shows a flat delta in the muted colour whatever deltaGood is", () => {
    render(<MetricCard label="COST" value="$0.04" delta={0} deltaGood="down" />);
    expect(deltaEl("0.00").getAttribute("style")).toContain("var(--text-muted)");
  });
});

describe("StackedBars", () => {
  const columns = [
    {
      label: "w1",
      title: "2026-11-16",
      segments: [
        { label: "Critical", value: 1, color: "var(--crit)" },
        { label: "Warning", value: 3, color: "var(--warn)" },
      ],
    },
    { label: "w2", segments: [{ label: "Critical", value: 0, color: "var(--crit)" }] },
  ];

  it("renders one column per entry with its label, title and segments", () => {
    render(<StackedBars columns={columns} legend={[{ label: "Critical", color: "var(--crit)" }]} />);
    expect(screen.getByText("w1")).toBeInTheDocument();
    expect(screen.getByText("w2")).toBeInTheDocument();
    const w1 = screen.getByRole("group", { name: "2026-11-16" });
    expect(w1).toHaveAttribute("data-total", "4");
    expect(within(w1).getByTitle("Critical: 1")).toBeInTheDocument();
    expect(within(w1).getByTitle("Warning: 3")).toHaveStyle({ height: "75%" });
    // a column without a title is named by its label; zero segments are not drawn
    const w2 = screen.getByRole("group", { name: "w2" });
    expect(w2).toHaveAttribute("data-total", "0");
    expect(within(w2).queryByTitle("Critical: 0")).not.toBeInTheDocument();
  });

  it("renders the legend", () => {
    render(
      <StackedBars
        columns={columns}
        legend={[
          { label: "Critical", color: "var(--crit)" },
          { label: "Warning", color: "var(--warn)" },
        ]}
      />,
    );
    expect(screen.getByText("Critical")).toBeInTheDocument();
    expect(screen.getByText("Warning")).toBeInTheDocument();
  });
});

describe("CircularScore", () => {
  it("shows the score by default and can hide it and override the colour", () => {
    render(<CircularScore score={78} />);
    expect(screen.getByText("78")).toBeInTheDocument();
    cleanup();
    const { container } = render(<CircularScore score={78} showValue={false} color="var(--warn)" />);
    expect(screen.queryByText("78")).not.toBeInTheDocument();
    expect(container.querySelectorAll("circle")[1]).toHaveAttribute("stroke", "var(--warn)");
  });
});
