import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ConventionSkillDraft, Skill } from "@devdigest/shared";
import conventions from "../../../../../../../../../messages/en/conventions.json";
import skills from "../../../../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { mockFetch } from "@/test/fetch-mock";
import { CreateConventionSkillModal } from "./CreateConventionSkillModal";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DRAFT: ConventionSkillDraft = {
  name: "repo-conventions",
  description: "Flag changes that break the house conventions of acme/payments-api",
  body: "House conventions of acme/payments-api.\n\n## error-handling\n- Use AppError. Evidence: `src/errors.ts:12-14`",
  convention_ids: ["c1", "c2"],
};

const SKILL: Skill = {
  id: "s1",
  name: "payments-conventions",
  description: DRAFT.description,
  type: "convention",
  source: "extracted",
  body: DRAFT.body,
  enabled: false,
  version: 1,
  evidence_files: ["src/errors.ts"],
};

function renderModal() {
  const onClose = vi.fn();
  const onCreated = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ conventions, skills }}>
        <ToastProvider>
          <CreateConventionSkillModal repoId="r1" onClose={onClose} onCreated={onCreated} />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { onClose, onCreated };
}

const createButton = () => screen.getByRole("button", { name: "Create skill" });

describe("CreateConventionSkillModal", () => {
  it("prefills the form from the server draft, hides the type and leaves the skill disabled", async () => {
    mockFetch({ "GET /repos/r1/conventions/skill-draft": () => ({ body: DRAFT }) });
    renderModal();
    expect(await screen.findByLabelText("Name")).toHaveValue(DRAFT.name);
    expect(screen.getByLabelText("Description")).toHaveValue(DRAFT.description);
    expect(screen.getByDisplayValue(/House conventions of acme\/payments-api/)).toBeInTheDocument();
    expect(screen.queryByText("Type")).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Enabled" })).toHaveAttribute("aria-checked", "false");
    expect(createButton()).toBeEnabled();
  });

  it("saves the edited draft disabled by default, then closes with a toast linking to Skills", async () => {
    const api = mockFetch({
      "GET /repos/r1/conventions/skill-draft": () => ({ body: DRAFT }),
      "POST /repos/r1/conventions/skill": () => ({ status: 201, body: SKILL }),
    });
    const { onClose, onCreated } = renderModal();
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: " payments-conventions " } });
    fireEvent.click(createButton());

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(SKILL));
    expect(api.writes()).toEqual([
      {
        method: "POST",
        path: "/repos/r1/conventions/skill",
        body: { name: "payments-conventions", description: DRAFT.description, body: DRAFT.body, enabled: false },
      },
    ]);
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByText("Skill payments-conventions created.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Skills" })).toHaveAttribute("href", "/skills");
  });

  it("sends enabled: true when the toggle is switched on", async () => {
    const api = mockFetch({
      "GET /repos/r1/conventions/skill-draft": () => ({ body: DRAFT }),
      "POST /repos/r1/conventions/skill": () => ({ status: 201, body: { ...SKILL, enabled: true } }),
    });
    const { onCreated } = renderModal();
    fireEvent.click(await screen.findByRole("switch", { name: "Enabled" }));
    fireEvent.click(createButton());
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(api.writes()[0]!.body).toMatchObject({ enabled: true });
  });

  it("cancel closes without saving", async () => {
    const api = mockFetch({ "GET /repos/r1/conventions/skill-draft": () => ({ body: DRAFT }) });
    const { onClose } = renderModal();
    await screen.findByLabelText("Name");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(api.writes()).toHaveLength(0);
  });

  it("blocks saving a blank name", async () => {
    mockFetch({ "GET /repos/r1/conventions/skill-draft": () => ({ body: DRAFT }) });
    renderModal();
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "  " } });
    expect(createButton()).toBeDisabled();
  });

  it("shows the server error inline on a name clash and stays open", async () => {
    mockFetch({
      "GET /repos/r1/conventions/skill-draft": () => ({ body: DRAFT }),
      "POST /repos/r1/conventions/skill": () => ({
        status: 422,
        body: { error: { code: "skill_name_taken", message: "A skill named repo-conventions already exists" } },
      }),
    });
    const { onClose } = renderModal();
    await screen.findByLabelText("Name");
    fireEvent.click(createButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("A skill named repo-conventions already exists");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows the server error when no convention is accepted", async () => {
    mockFetch({
      "GET /repos/r1/conventions/skill-draft": () => ({
        status: 422,
        body: { error: { code: "no_accepted_conventions", message: "Accept at least one convention first" } },
      }),
    });
    renderModal();
    expect(await screen.findByRole("alert")).toHaveTextContent("Accept at least one convention first");
    expect(createButton()).toBeDisabled();
  });
});
