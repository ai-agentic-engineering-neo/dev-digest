import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Agent, CiFile } from "@devdigest/shared";
import messages from "../../../../../../messages/en/ci.json";
import { ExportCiWizard } from "./ExportCiWizard";

const WORKFLOW = ".github/workflows/devdigest-review.yml";
const AGENT = {
  id: "ag1",
  name: "Security Reviewer",
  provider: "openrouter",
  enabled: true,
} as Agent;

const FILES: CiFile[] = [
  { path: ".devdigest/agents/security-reviewer.yaml", contents: "name: Security Reviewer", editable: false },
  { path: ".devdigest/memory.jsonl", contents: "", editable: false },
  { path: WORKFLOW, contents: "name: DevDigest Review", editable: true },
];
const REPO = { id: "r1", full_name: "acme/payments-api" };

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

interface Calls {
  preview: unknown[];
  install: unknown[];
}
let calls: Calls;
let repos: unknown[];
let installResponse: () => Promise<Response>;

function stubApi() {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      if (url.endsWith("/repos")) return json(repos);
      if (url.endsWith("/export-ci/preview")) {
        calls.preview.push(body);
        return json({ files: FILES });
      }
      if (url.endsWith("/export-ci")) {
        calls.install.push(body);
        return installResponse();
      }
      return json({});
    }),
  );
}

function renderWizard() {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextIntlClientProvider locale="en" messages={{ ci: messages }}>
        <ExportCiWizard agent={AGENT} onClose={onClose} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { onClose };
}

const okInstall = (pr_url: string | null) => () =>
  json({ installation: { id: "i1" }, files: FILES, pr_url });

async function toPreview() {
  fireEvent.change(await screen.findByLabelText("Target repository"), { target: { value: REPO.full_name } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByText("FILES TO CREATE");
}

beforeEach(() => {
  calls = { preview: [], install: [] };
  repos = [REPO];
  installResponse = okInstall("https://github.com/acme/payments-api/pull/9");
  stubApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ExportCiWizard", () => {
  it("shows the stepper, the target cards and keeps Continue disabled until a repo is chosen", async () => {
    renderWizard();
    // title and subtitle
    expect(await screen.findByText("Export to CI")).toBeInTheDocument();
    expect(screen.getByText("Run Security Reviewer automatically on pull requests")).toBeInTheDocument();
    // the three other targets are disabled and labelled
    for (const name of [/CircleCI/, /Jenkins/, /Generic CLI/]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-disabled", "true");
    }
    expect(screen.getAllByText("Coming soon")).toHaveLength(3);
    // GitHub Actions is recommended and selected
    expect(screen.getByRole("button", { name: /GitHub Actions/ })).toHaveAttribute("aria-pressed", "true");
    // no repo chosen → Continue disabled
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("shows an empty state with a link when no repository is connected", async () => {
    repos = [];
    renderWizard();
    // link to add a repository, Continue stays disabled
    expect(await screen.findByRole("link", { name: "Add a repository" })).toHaveAttribute("href", "/onboarding");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("walks Target → Preview → Configure → Install and opens a PR with the success checklist", async () => {
    renderWizard();
    await toPreview();
    // preview requested with the default triggers
    expect(calls.preview[0]).toEqual({ repo: REPO.full_name, triggers: ["opened", "synchronize"], post_as: "github_review" });
    // the first file is read-only; only the workflow carries the editable badge
    expect(screen.getByText("read-only")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /devdigest-review\.yml/ }));
    expect(screen.getByText("editable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    // configure: reopened is unchecked by default, GitHub review preselected
    expect(screen.getByRole("checkbox", { name: "pull_request:reopened" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("radio", { name: /GitHub review/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    // install card names repo and file count
    expect(screen.getByText(/opens a PR in acme\/payments-api titled/)).toHaveTextContent("with the 3 generated files");
    expect(screen.getByRole("link", { name: /Need help/ })).toHaveAttribute("target", "_blank");
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    // success view: PR link and checklist
    const pr = await screen.findByRole("link", { name: "View pull request" });
    expect(pr).toHaveAttribute("href", "https://github.com/acme/payments-api/pull/9");
    expect(pr).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(/OPENROUTER_API_KEY in the repository settings/)).toBeInTheDocument();
    expect(screen.getByText(/DevDigest Review \/ review/)).toBeInTheDocument();
    // the unedited workflow is not sent
    expect(calls.install[0]).toEqual({
      repo: REPO.full_name,
      triggers: ["opened", "synchronize"],
      post_as: "github_review",
      action: "open_pr",
    });
  });

  it("requires at least one trigger", async () => {
    renderWizard();
    await toPreview();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request:opened" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request:synchronize" }));
    // zero triggers → message and disabled Continue, no extra preview request
    expect(await screen.findByText("Select at least one trigger.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    expect(calls.preview).toHaveLength(2);
  });

  it("asks before overwriting a hand-edited workflow and keeps it when declined", async () => {
    renderWizard();
    await toPreview();
    fireEvent.click(screen.getByRole("button", { name: /devdigest-review\.yml/ }));
    fireEvent.change(screen.getByLabelText("Workflow file contents"), { target: { value: "name: mine" } });
    // notice that the edit is no longer checked
    expect(screen.getByText(/no longer checked by DevDigest/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    // decline: the config does not change and no new preview is requested
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request:reopened" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("checkbox", { name: "pull_request:reopened" })).toHaveAttribute("aria-checked", "false");
    expect(calls.preview).toHaveLength(1);
    // accept: the config changes and the workflow is regenerated
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "pull_request:reopened" }));
    await waitFor(() => expect(calls.preview).toHaveLength(2));
    expect(calls.preview[1]).toMatchObject({ triggers: ["opened", "synchronize", "reopened"] });
  });

  it("sends the edited workflow on install", async () => {
    renderWizard();
    await toPreview();
    fireEvent.click(screen.getByRole("button", { name: /devdigest-review\.yml/ }));
    fireEvent.change(screen.getByLabelText("Workflow file contents"), { target: { value: "name: mine" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    await screen.findByText("Installed");
    // the edited contents travel verbatim
    expect(calls.install[0]).toMatchObject({ workflow: "name: mine" });
  });

  it("prevents a second submission while installing", async () => {
    let release: (r: Response) => void = () => {};
    installResponse = () => new Promise<Response>((res) => (release = res));
    renderWizard();
    await toPreview();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    // in flight: button shows progress and is disabled; a second click sends nothing
    const busy = await screen.findByRole("button", { name: "Installing…" });
    expect(busy).toBeDisabled();
    fireEvent.click(busy);
    expect(calls.install).toHaveLength(1);
    release(new Response(JSON.stringify({ installation: {}, files: FILES, pr_url: null }), { status: 200 }));
    await screen.findByText("Installed");
  });

  it("downloads a zip for the manual option", async () => {
    const createObjectURL = vi.fn(() => "blob:x");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    // jsdom cannot navigate to a blob URL; the download click is a no-op
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    installResponse = okInstall(null);
    renderWizard();
    await toPreview();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("radio", { name: /Copy files as a zip/ }));
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    // success without a PR link, and the zip was created
    await screen.findByText(/The zip was downloaded/);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(calls.install[0]).toMatchObject({ action: "files" });
  });

  it("shows the server error and keeps the zip option available", async () => {
    installResponse = () =>
      json({ error: { code: "github_workflow_scope", message: "Token needs the workflow scope." } }, 403);
    renderWizard();
    await toPreview();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    // the message is shown, retry is possible and the zip radio is still enabled
    expect(await screen.findByText("Token needs the workflow scope.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install" })).toBeEnabled();
    expect(screen.getByRole("radio", { name: /Copy files as a zip/ })).toBeEnabled();
  });

  it("explains that one agent per repository is supported", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.endsWith("/repos")
          ? json([REPO])
          : json({ error: { code: "repo_has_other_agent", message: "Taken by Other." } }, 409),
      ),
    );
    renderWizard();
    fireEvent.change(await screen.findByLabelText("Target repository"), { target: { value: REPO.full_name } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    // friendly text plus the server message, still on step 1
    expect(await screen.findByText(/Only one agent per repository is supported\. Taken by Other\./)).toBeInTheDocument();
    expect(screen.queryByText("FILES TO CREATE")).toBeNull();
  });
});
