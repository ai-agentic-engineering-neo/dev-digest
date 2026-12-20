import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { CiFile } from "@devdigest/shared";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { RepoProvider } from "@/lib/repo-context";
import { saveBlob } from "@/lib/download";
import { ExportWizard } from "./ExportWizard";

vi.mock("next/navigation", () => ({ usePathname: () => "/agents/ag1" }));
vi.mock("@/lib/download", () => ({ saveBlob: vi.fn() }));

const WORKFLOW = ".github/workflows/devdigest-review.yml";
const FILES: CiFile[] = [
  { path: WORKFLOW, contents: "name: review", editable: true },
  { path: ".devdigest/agents/sec.yaml", contents: "name: sec", editable: true },
  { path: ".devdigest/runner/index.js", contents: "", editable: false, size_bytes: 2048 },
];
const PR_URL = "https://github.com/o/r1/pull/7";

type Reply = unknown;
function api(over: { preview?: () => Reply; exportCi?: () => Reply } = {}) {
  return mockApi((_method, path) => {
    if (path === "/repos") return [{ id: "r1", full_name: "o/r1" }, { id: "r2", full_name: "o/r2" }];
    if (path === "/agents/ag1/ci/preview") {
      return over.preview ? over.preview() : { files: FILES, generator_version: 2, config_hash: "h" };
    }
    if (path === "/agents/ag1/export-ci") return over.exportCi ? over.exportCi() : { installation: {}, files: FILES, pr_url: PR_URL };
    if (path === "/agents/ag1/export-ci/zip") return { zip: true };
    return undefined;
  });
}

function open(onClose = vi.fn()) {
  renderWithProviders(
    <RepoProvider>
      <ExportWizard agent={{ id: "ag1", name: "Security Reviewer" }} onClose={onClose} />
    </RepoProvider>,
  );
  return onClose;
}

const next = () => fireEvent.click(screen.getByRole("button", { name: "Continue" }));
const previewCalls = (calls: ReturnType<typeof api>) => calls.filter((c) => c.path === "/agents/ag1/ci/preview");

async function toPreview() {
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
  next();
  await screen.findByText("FILES TO CREATE");
}

async function toInstall() {
  await toPreview();
  next();
  next();
}

beforeEach(() => vi.mocked(saveBlob).mockClear());

describe("ExportWizard", () => {
  it("Target: GitHub Actions is selected and recommended, the rest are coming soon; the active repo is preselected", async () => {
    api();
    open();
    const dialog = screen.getByRole("dialog", { name: "Export to CI" });
    expect(within(dialog).getByRole("button", { name: /GitHub Actions/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByText("recommended")).toBeInTheDocument();
    for (const name of [/CircleCI/, /Jenkins/, /Generic CLI/]) {
      expect(within(dialog).getByRole("button", { name })).toBeDisabled();
    }
    expect(within(dialog).getAllByText("coming soon")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    await waitFor(() => expect(screen.getByLabelText("Target repository")).toHaveValue("o/r1"));
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("Preview lists every file, marks an edit, shows the runner read-only; Configure keeps one trigger on and regenerates on change", async () => {
    const calls = api();
    open();
    await toPreview();
    expect(previewCalls(calls)).toHaveLength(1);
    for (const f of FILES) expect(screen.getByText(f.path)).toBeInTheDocument();
    expect(screen.getByText("read-only")).toBeInTheDocument();
    expect(screen.getByText("2048 bytes")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: `Contents of ${WORKFLOW}` }), { target: { value: "name: mine" } });
    expect(screen.getByText("edited")).toBeInTheDocument();
    fireEvent.click(screen.getByText(".devdigest/runner/index.js"));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    next();
    const opened = screen.getByRole("button", { name: "pull_request:opened" });
    const sync = screen.getByRole("button", { name: "pull_request:synchronize" });
    expect(opened).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "pull_request:reopened" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(opened);
    fireEvent.click(sync);
    expect(sync).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("radiogroup", { name: "Post results as" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: /GitHub review/ })).toBeChecked();
    // AC-16: the default carries the "recommended" tag and the verdict hint.
    const group = screen.getByRole("radiogroup", { name: "Post results as" });
    expect(within(group).getByText("recommended")).toBeInTheDocument();
    expect(screen.getByText(/Only a GitHub review carries a verdict/)).toBeInTheDocument();
    // AC-17: the merge-blocking hint names "Fail CI on" and the branch-protection check.
    expect(screen.getByText(/Fail CI on.*required status check.*branch protection/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /PR comment/ }));
    await waitFor(() => expect(previewCalls(calls)).toHaveLength(3));
    expect(previewCalls(calls)[2]!.body).toMatchObject({ post_as: "pr_comment", triggers: ["synchronize"] });
  });

  it("Install: an edited workflow with changed options asks Keep or Regenerate; Regenerate drops the edit; Install posts once and links the PR", async () => {
    const calls = api();
    open();
    await toPreview();
    fireEvent.change(screen.getByRole("textbox", { name: `Contents of ${WORKFLOW}` }), { target: { value: "name: mine" } });
    next();
    fireEvent.click(screen.getByRole("radio", { name: /None/ }));
    await waitFor(() => expect(previewCalls(calls)).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    next();

    expect(screen.getByRole("group", { name: "Options changed after you edited the workflow" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(screen.queryByRole("group", { name: "Options changed after you edited the workflow" })).not.toBeInTheDocument();

    expect(screen.getByText(/o\/r1 on branch devdigest\/ci with 3 files/)).toBeInTheDocument();
    // AC-20: one note names the secret and the workflow write permission.
    expect(screen.getByText(/Add OPENROUTER_API_KEY as a repository Actions secret.*workflow write permission/)).toBeInTheDocument();
    const docs = screen.getByRole("link", { name: "GitHub Action setup docs →" });
    expect(docs).toHaveAttribute("href", "https://github.com/DanZhul/dev-digest/blob/main/docs/ci-export.md");
    expect(docs).toHaveAttribute("target", "_blank");

    const install = screen.getByRole("button", { name: "Install" });
    fireEvent.click(install);
    fireEvent.click(install);
    expect(await screen.findByRole("link", { name: "View pull request" })).toHaveAttribute("href", PR_URL);
    const posts = calls.filter((c) => c.path === "/agents/ag1/export-ci");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.body).toMatchObject({ repo: "o/r1", post_as: "none", files: [] });
  });

  it("a failed export shows the reason and keeps the zip, which carries the edits", async () => {
    api({ exportCi: () => new ApiErrorReply(502, { error: { code: "github_refused", message: "token lacks workflow scope" } }) });
    open();
    await toPreview();
    fireEvent.change(screen.getByRole("textbox", { name: `Contents of ${WORKFLOW}` }), { target: { value: "name: mine" } });
    next();
    next();
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    expect(await screen.findByText(/token lacks workflow scope/)).toBeInTheDocument();

    const zip = screen.getByRole("button", { name: "Download files as a zip" });
    expect(zip).toBeEnabled();
    fireEvent.click(zip);
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), "devdigest-ci.zip"));
    const zipCall = vi.mocked(fetch).mock.calls.find((c) => String(c[0]).endsWith("/export-ci/zip"));
    expect(JSON.parse(String((zipCall![1] as RequestInit).body)).files).toEqual([{ path: WORKFLOW, contents: "name: mine" }]);
  });

  it("repo_has_other_agent names the installed agent and disables Install", async () => {
    api({
      exportCi: () =>
        new ApiErrorReply(409, { error: { code: "repo_has_other_agent", message: "x", details: { agent_id: "a2", agent_name: "Style Bot" } } }),
    });
    open();
    await toInstall();
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    expect(await screen.findByText(/Style Bot is already installed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install" })).toBeDisabled();
  });

  it("secret_in_bundle returns to Preview with the named file selected", async () => {
    api({
      exportCi: () =>
        new ApiErrorReply(422, { error: { code: "secret_in_bundle", message: "x", details: { path: ".devdigest/agents/sec.yaml" } } }),
    });
    open();
    await toInstall();
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    expect(await screen.findByText(/The file \.devdigest\/agents\/sec\.yaml looks like it contains a secret/)).toBeInTheDocument();
    expect(screen.getByText("FILES TO CREATE")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /\.devdigest\/agents\/sec\.yaml/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("a preview failure shows the server's error with Retry and keeps Continue disabled", async () => {
    let fail = true;
    api({
      preview: () =>
        fail ? new ApiErrorReply(409, { error: { code: "runner_bundle_missing", message: "Runner bundle is not built" } }) : { files: FILES, generator_version: 2, config_hash: "h" },
    });
    open();
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    next();
    expect(await screen.findByText("Runner bundle is not built")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("FILES TO CREATE")).toBeInTheDocument();
  });

  it("closing with an edit asks for confirmation first", async () => {
    api();
    const onClose = open();
    await toPreview();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    onClose.mockClear();
    fireEvent.change(screen.getByRole("textbox", { name: `Contents of ${WORKFLOW}` }), { target: { value: "name: mine" } });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Discard your edits?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard and close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
