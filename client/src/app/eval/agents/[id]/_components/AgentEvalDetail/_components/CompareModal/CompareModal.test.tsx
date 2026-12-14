import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../../messages/en/eval.json";
import { CompareModal } from "./CompareModal";

const header = (over: Record<string, unknown>) => ({
  agent_version: 6,
  provider: "openai",
  model: "gpt-4.1",
  strategy: "single-pass",
  dataset_version: 1,
  trials: 1,
  skills: [],
  cost_usd: 0.21,
  cost_partial: false,
  metrics: { recall: 0.78, precision: 0.93, grounding_pass_rate: 0.94 },
  ...over,
});

const OLD_PROMPT = "Be strict.\nCheck secrets.";
const NEW_PROMPT = "Be strict.\nCheck secrets.\n<b>Flag unused imports.</b>";

let sameDataset = true;
let runs: Record<string, Record<string, unknown>>;
let agent: Record<string, unknown>;
let agentStatus = 200;
let runBReply: (() => Promise<Response>) | null = null;
let promoteReply: () => Promise<Response>;
let calls: { method: string; path: string; body?: unknown }[];

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
const apiError = (status: number, code: string, message: string) => json({ error: { code, message } }, status);

function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = String(input);
  const path = url.slice(url.indexOf("/", 8));
  const method = init?.method ?? "GET";
  calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  if (path.startsWith("/eval-runs/compare"))
    return json({
      a: header({}),
      b: header({ agent_version: 7, cost_usd: 0.23, metrics: { recall: 0.82, precision: 0.91, grounding_pass_rate: 0.95 } }),
      delta: { recall: 4, precision: -2, grounding_pass_rate: 1, cost_usd: 0.02 },
      same_dataset: sameDataset,
    });
  if (method === "POST" && path === "/eval-runs/a/promote") return promoteReply();
  if (method === "POST" && path === "/eval-runs/b/promote") return promoteReply();
  const run = path.match(/^\/eval-runs\/(\w+)$/);
  if (run) return run[1] === "b" && runBReply ? runBReply() : json(runs[run[1]!]);
  if (path === "/agents/ag1") return agentStatus === 200 ? json(agent) : apiError(agentStatus, "internal_error", "agent boom");
  return json({}, 404);
}

const RESULT = { agent_id: "ag1", agent_version_before: 9, agent_version_after: 10, restored_from_version: 7 };
const onPromoted = vi.fn();
const onClose = vi.fn();

beforeEach(() => {
  sameDataset = true;
  agentStatus = 200;
  runBReply = null;
  calls = [];
  runs = {
    a: { id: "a", status: "succeeded", agent_version: 6, system_prompt: OLD_PROMPT, provider: "openai", model: "gpt-4.1", strategy: "single-pass" },
    b: { id: "b", status: "succeeded", agent_version: 7, system_prompt: NEW_PROMPT, provider: "openai", model: "gpt-4.1", strategy: "single-pass" },
  };
  agent = { id: "ag1", name: "Security Reviewer", version: 9, system_prompt: "Something else", provider: "openai", model: "gpt-4.1", strategy: "single-pass" };
  promoteReply = () => json(RESULT);
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  onPromoted.mockReset();
  onClose.mockReset();
});

function renderModal(running = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <CompareModal a="a" b="b" agentId="ag1" running={running} onClose={onClose} onPromoted={onPromoted} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const promoteBtn = (v: number) => screen.findByRole("button", { name: `Promote v${v}` });
const agentGets = () => calls.filter((c) => c.method === "GET" && c.path === "/agents/ag1").length;

describe("CompareModal", () => {
  it("shows old → new values with deltas and a literal prompt diff", async () => {
    renderModal();
    // title carries both agent versions
    expect(await screen.findByText("Compare runs · v6 → v7")).toBeInTheDocument();
    // recall 78% → 82%, precision shows a drop
    expect(await screen.findByText("78% → 82%")).toBeInTheDocument();
    expect(screen.getByText("▼ 2pt")).toBeInTheDocument();
    // the added prompt line is shown as plain text, markup not interpreted
    expect(await screen.findByText("+ <b>Flag unused imports.</b>")).toHaveAttribute("data-diff", "add");
    // no dataset warning for the same dataset
    expect(screen.queryByText(/Different case sets/)).toBeNull();
  });

  it("warns when the runs used different datasets", async () => {
    sameDataset = false;
    renderModal();
    // the deltas are not directly comparable
    expect(await screen.findByText("Different case sets — metrics are not directly comparable")).toBeInTheDocument();
  });

  it("refetches the agent when opened and shows a Promote button per run once loaded", async () => {
    renderModal();
    // both runs offer a promote with their agent version
    expect(await promoteBtn(6)).toBeEnabled();
    expect(await promoteBtn(7)).toBeEnabled();
    // the agent was requested when the modal opened
    expect(agentGets()).toBeGreaterThanOrEqual(1);
  });

  it("disables every Promote button while the agent request failed", async () => {
    agentStatus = 500;
    renderModal();
    // wait until the runs are loaded and the agent request has failed
    await waitFor(() => expect(screen.queryAllByRole("button", { name: /^Promote v/ })).toHaveLength(2));
    await waitFor(() => expect(agentGets()).toBeGreaterThan(0));
    // nothing can be promoted without knowing the agent
    for (const b of screen.getAllByRole("button", { name: /^Promote v/ })) expect(b).toBeDisabled();
  });

  it("enables no Promote button while either run is still loading", async () => {
    runBReply = () => new Promise<Response>(() => {});
    renderModal();
    // the loaded run's button appears but stays disabled
    expect(await promoteBtn(6)).toBeDisabled();
    // the loading run has no enabled button either
    for (const b of screen.getAllByRole("button", { name: /^Promote v/ })) expect(b).toBeDisabled();
  });

  it("labels a run whose prompt equals the agent's as a disabled 'Current config'", async () => {
    agent.system_prompt = NEW_PROMPT;
    renderModal();
    // the newer run matches the agent
    expect(await screen.findByRole("button", { name: "Current config" })).toBeDisabled();
    // the older run can still be promoted
    expect(await promoteBtn(6)).toBeEnabled();
  });

  it("shows a single disabled 'Current config' when both runs share the agent's prompt", async () => {
    runs.a!.system_prompt = NEW_PROMPT;
    agent.system_prompt = NEW_PROMPT;
    renderModal();
    // the newer run is the only button
    expect(await screen.findByRole("button", { name: "Current config" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^Promote v/ })).toBeNull();
  });

  it("closes the confirm dialog on Cancel without sending a request", async () => {
    renderModal();
    fireEvent.click(await promoteBtn(6));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    // dialog gone
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull());
    // nothing was posted
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("promotes with the agent's version, locks the buttons while pending, then reports the result and prompt", async () => {
    let release!: () => void;
    promoteReply = () => new Promise((res) => (release = () => res(new Response(JSON.stringify(RESULT), { status: 200 }))));
    renderModal();
    fireEvent.click(await promoteBtn(6));
    fireEvent.click(await screen.findByRole("button", { name: "Promote" }));
    // in flight: the dialog button shows the busy label and both footer buttons are disabled
    const busy = await screen.findByRole("button", { name: "Promoting…" });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Promote v6" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Promote v7" })).toBeDisabled();
    release();
    await waitFor(() => expect(onPromoted).toHaveBeenCalledTimes(1));
    // the result and the OLDER run's prompt are handed to the parent
    expect(onPromoted).toHaveBeenCalledWith(RESULT, OLD_PROMPT);
    // the request carried the agent's current version only
    expect(calls.find((c) => c.method === "POST")).toEqual({ method: "POST", path: "/eval-runs/a/promote", body: { expected_agent_version: 9 } });
  });

  it("on 409 agent_changed keeps the modal, shows the message and refetches the agent", async () => {
    promoteReply = () => apiError(409, "agent_changed", "changed");
    renderModal();
    fireEvent.click(await promoteBtn(6));
    await screen.findByRole("button", { name: "Promote" });
    const before = agentGets();
    fireEvent.click(screen.getByRole("button", { name: "Promote" }));
    // the notice is shown in the compare modal
    expect(await screen.findByText("The agent was changed since you opened this comparison")).toBeInTheDocument();
    // the confirm dialog closed
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    // a second GET of the agent
    await waitFor(() => expect(agentGets()).toBeGreaterThan(before));
    expect(onPromoted).not.toHaveBeenCalled();
  });

  it("on 409 already_current refetches and shows 'Current config' for that run", async () => {
    promoteReply = () => {
      // the agent now carries the run's prompt
      agent.system_prompt = OLD_PROMPT;
      return apiError(409, "already_current", "same");
    };
    renderModal();
    fireEvent.click(await promoteBtn(6));
    fireEvent.click(await screen.findByRole("button", { name: "Promote" }));
    // the older run's button turns into the disabled current label
    expect(await screen.findByRole("button", { name: "Current config" })).toBeDisabled();
  });

  it("keeps the confirm dialog open with the server message on a 500", async () => {
    promoteReply = () => apiError(500, "internal_error", "server exploded");
    renderModal();
    fireEvent.click(await promoteBtn(6));
    fireEvent.click(await screen.findByRole("button", { name: "Promote" }));
    // the message is shown inline in the dialog
    expect(await screen.findByRole("alert")).toHaveTextContent("server exploded");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    // no refetch beyond the mount one
    expect(onPromoted).not.toHaveBeenCalled();
  });

  it("keeps the confirm dialog open with the network message when the request cannot be sent", async () => {
    promoteReply = () => Promise.reject(new TypeError("offline"));
    renderModal();
    fireEvent.click(await promoteBtn(6));
    fireEvent.click(await screen.findByRole("button", { name: "Promote" }));
    // the API client wraps network failures in a readable message
    const dialogs = await screen.findAllByRole("alert");
    expect(within(dialogs[0]!.parentElement!).getByText(/Cannot reach the DevDigest engine/)).toBeInTheDocument();
  });

  it("tells the confirm dialog that an eval run is in progress", async () => {
    renderModal(true);
    fireEvent.click(await promoteBtn(6));
    // the note is shown and Promote stays enabled
    expect(await screen.findByText("An eval run is in progress; it keeps using the previous version.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Promote" })).toBeEnabled();
  });
});
