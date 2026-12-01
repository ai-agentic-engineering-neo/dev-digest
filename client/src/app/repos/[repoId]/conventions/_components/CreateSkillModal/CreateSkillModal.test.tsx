import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { ConventionSkillDraft } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { CreateSkillModal } from "./CreateSkillModal";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => push.mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DRAFT: ConventionSkillDraft = {
  name: "repo-conventions",
  description: "2 house conventions extracted from acme/api",
  body: "# repo-conventions",
  convention_count: 2,
};
const PREVIEW = "GET /repos/r1/conventions/skill-preview";
const CREATE = "POST /repos/r1/conventions/skill";
const SAVE_PATH = "/repos/r1/conventions/skill";

const api = (extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({
    [PREVIEW]: () => ({ body: DRAFT }),
    "POST /skills/count-tokens": () => ({ body: { tokens: 42 } }),
    ...extra,
  });

function open() {
  const onClose = vi.fn();
  renderWithProviders(<CreateSkillModal repoId="r1" repoName="acme/api" onClose={onClose} />);
  return onClose;
}
const field = (name: string) => screen.findByRole("textbox", { name });
const button = (name: string) => screen.getByRole("button", { name });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

describe("CreateSkillModal", () => {
  it("prefills the draft, disabled by default, and saves the edited fields", async () => {
    const http = api({
      [CREATE]: () => ({ status: 201, body: { id: "sk9", name: "api-rules" } }),
    });
    const onClose = open();

    expect(await field("Name")).toHaveValue("repo-conventions");
    expect(
      screen.getByText(/Merged from 2 accepted conventions in acme\/api\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Enabled" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(await screen.findByText("42 tokens")).toBeInTheDocument();

    type(await field("Name"), " api-rules ");
    type(await field("Description"), "Our rules");
    type(await field("Skill body"), "# Edited");
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    fireEvent.click(button("Create skill"));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills/sk9"));
    expect(http.sent("POST", SAVE_PATH).map((r) => r.body)).toEqual([
      { name: "api-rules", description: "Our rules", body: "# Edited", enabled: true },
    ]);
    expect(screen.getByText("Skill “api-rules” created")).toBeInTheDocument();
    expect(onClose).toHaveBeenCalled();
  });

  it("creates nothing on Cancel", async () => {
    const http = api();
    const onClose = open();
    await field("Name");
    fireEvent.click(button("Cancel"));
    expect(onClose).toHaveBeenCalled();
    expect(http.sent("POST", SAVE_PATH)).toHaveLength(0);
  });

  it("requires a name, a description and a body", async () => {
    api();
    open();
    for (const label of ["Name", "Description", "Skill body"]) {
      const input = await field(label);
      const before = (input as HTMLInputElement).value;
      type(input, label === "Skill body" ? "" : "  ");
      expect(button("Create skill")).toBeDisabled();
      type(input, before);
      expect(button("Create skill")).toBeEnabled();
    }
  });

  it("shows a taken name under the field until the name changes", async () => {
    api({
      [CREATE]: () => ({
        status: 409,
        body: { error: { code: "skill_name_taken", message: "taken" } },
      }),
    });
    const onClose = open();
    await field("Name");
    fireEvent.click(button("Create skill"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A skill with this name already exists.",
    );
    expect(await field("Name")).toHaveAttribute("aria-invalid", "true");
    expect(onClose).not.toHaveBeenCalled();
    type(await field("Name"), "other");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains a preview that cannot be built", async () => {
    api({
      [PREVIEW]: () => ({
        status: 409,
        body: { error: { code: "conventions_none_accepted", message: "none" } },
      }),
    });
    open();
    expect(await screen.findByText("Accept at least one convention first.")).toBeInTheDocument();
    expect(button("Create skill")).toBeDisabled();
  });
});
