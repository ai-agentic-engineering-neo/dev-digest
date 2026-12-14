import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, EvalRunDetail } from "@devdigest/shared";
import messages from "../../../../../../../../../../../messages/en/eval.json";
import { PromoteConfirm } from "./PromoteConfirm";

afterEach(cleanup);

const agent = (over: Partial<Agent> = {}) =>
  ({ id: "ag1", name: "Security Reviewer", version: 9, system_prompt: "Be strict.", provider: "openai", model: "gpt-4.1", strategy: "single-pass", ...over }) as Agent;
const run = (over: Partial<EvalRunDetail> = {}) =>
  ({ id: "r1", agent_version: 7, system_prompt: "Be strict.\n<script>alert(1)</script>\n**bold**", provider: "openai", model: "gpt-4.1", strategy: "single-pass", ...over }) as EvalRunDetail;

function setup(props: Partial<React.ComponentProps<typeof PromoteConfirm>> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <PromoteConfirm agent={agent()} run={run()} running={false} pending={false} error={null} onConfirm={onConfirm} onCancel={onCancel} {...props} />
    </NextIntlClientProvider>,
  );
  return { onConfirm, onCancel, ...view };
}

describe("PromoteConfirm", () => {
  it("shows the agent, both versions, the note and renders the prompt as literal text in a wrapped, scrollable box", () => {
    const { baseElement } = setup();
    // agent name with current and target version
    expect(screen.getByText("Security Reviewer · v9 → v7")).toBeInTheDocument();
    // fixed note
    expect(screen.getByText("Only the system prompt is changed. Provider, model, strategy and skills stay as they are now.")).toBeInTheDocument();
    // markup is visible text, never an element
    expect(baseElement.querySelector("script")).toBeNull();
    expect(screen.getByText("+ <script>alert(1)</script>")).toHaveAttribute("data-diff", "add");
    expect(screen.getByText("+ **bold**")).toBeInTheDocument();
    const line = screen.getByText("+ **bold**");
    // long lines wrap
    expect(line.style.whiteSpace).toBe("pre-wrap");
    // fixed height with inner scroll
    const box = line.parentElement!;
    expect(box.style.maxHeight).toBe("260px");
    expect(box.style.overflow).toBe("auto");
  });

  it("lists each differing config field as run / current and notes the measured values", () => {
    setup({ run: run({ model: "gpt-4o" }) });
    // only the model differs
    expect(screen.getByText("Model — run: gpt-4o / current: gpt-4.1")).toBeInTheDocument();
    expect(screen.queryByText(/^Provider —/)).toBeNull();
    expect(screen.getByText("The eval results of v7 were measured with the run's values.")).toBeInTheDocument();
  });

  it("shows no config section when provider, model and strategy match", () => {
    setup();
    // nothing differs
    expect(screen.queryByText("CONFIGURATION DIFFERS")).toBeNull();
  });

  it("shows the in-progress note only while a run is running", () => {
    const { unmount } = setup({ running: true });
    // note visible
    expect(screen.getByText("An eval run is in progress; it keeps using the previous version.")).toBeInTheDocument();
    unmount();
    setup({ running: false });
    // note hidden
    expect(screen.queryByText(/An eval run is in progress/)).toBeNull();
  });

  it("Cancel calls only onCancel and Promote calls only onConfirm", () => {
    const { onConfirm, onCancel } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    // cancel does not confirm
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Promote" }));
    // confirm fires once
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("disables Promote with a busy indicator while pending", () => {
    setup({ pending: true });
    const btn = screen.getByRole("button", { name: "Promoting…" });
    // busy and not clickable
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });

  it("shows an error inline as an alert", () => {
    setup({ error: "server exploded" });
    // visible to assistive tech
    expect(screen.getByRole("alert")).toHaveTextContent("server exploded");
  });
});
