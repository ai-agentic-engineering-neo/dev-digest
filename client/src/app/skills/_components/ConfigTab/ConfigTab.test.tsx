import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { Skill } from "@devdigest/shared";
import { makeSkill } from "@/test/skill-fixtures";
import { mockApi, renderWithProviders } from "@/test/render";
import { ConfigTab } from "./ConfigTab";
import { clearDrafts } from "@/app/skills/_components/skill-draft";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => push.mockClear());
afterEach(() => {
  cleanup();
  clearDrafts();
  vi.unstubAllGlobals();
});

const SKILL = makeSkill();
const body = () => screen.getByRole("textbox", { name: "Skill body" });
const name = () => screen.getByRole("textbox", { name: "Name" });
const button = (label: string) => screen.getByRole("button", { name: label });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

const api = (extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({
    "POST /skills/count-tokens": () => ({ body: { tokens: 42 } }),
    ...extra,
  });

describe("ConfigTab", () => {
  it("marks body edits as unsaved, asks for a change note and saves only what changed", async () => {
    const saved: Skill = { ...SKILL, body: "# New rule", version: 3 };
    const http = api({ "PUT /skills/sk1": () => ({ body: saved }) });
    renderWithProviders(<ConfigTab skill={SKILL} />);

    expect(screen.getByRole("heading", { name: "Configuration" })).toBeInTheDocument();
    expect(screen.getByText("v2")).toBeInTheDocument();
    expect(screen.getByText(/Saving snapshots the body as/)).toHaveTextContent(
      "Saving snapshots the body as v3",
    );
    expect(await screen.findByText("42 tokens")).toBeInTheDocument();
    expect(button("Save skill")).toBeDisabled();
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Change note" })).not.toBeInTheDocument();

    type(body(), "# New rule");
    expect(screen.getByText("unsaved")).toBeInTheDocument();
    type(screen.getByRole("textbox", { name: "Change note" }), "  Tightened the rule ");
    fireEvent.click(button("Save skill"));

    await waitFor(() => expect(http.sent("PUT", "/skills/sk1")).toHaveLength(1));
    expect(http.sent("PUT", "/skills/sk1")[0]!.body).toEqual({
      body: "# New rule",
      note: "Tightened the rule",
    });
    expect(await screen.findByText("Skill saved (v3)")).toBeInTheDocument();
  });

  it("has no change note without a body change", () => {
    api();
    renderWithProviders(<ConfigTab skill={SKILL} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(button("Save skill")).toBeEnabled();
    // Saving this edit makes no new version.
    expect(screen.queryByText(/Saving snapshots the body/)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Change note" })).not.toBeInTheDocument();
  });

  it("keeps a draft with its own skill and drops it on Cancel", () => {
    api();
    const first = renderWithProviders(<ConfigTab skill={SKILL} />);
    type(body(), "draft of the first");
    first.unmount();

    const other = renderWithProviders(
      <ConfigTab skill={makeSkill({ id: "sk2", name: "other", body: "other body" })} />,
    );
    expect(body()).toHaveValue("other body");
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
    other.unmount();

    renderWithProviders(<ConfigTab skill={SKILL} />);
    expect(body()).toHaveValue("draft of the first");
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    fireEvent.click(button("Cancel"));
    expect(body()).toHaveValue(SKILL.body);
  });

  it("creates a skill and opens it", async () => {
    const http = api({
      "POST /skills": () => ({ status: 201, body: makeSkill({ id: "sk9", version: 1 }) }),
    });
    renderWithProviders(<ConfigTab />);
    expect(button("Save skill")).toBeDisabled();
    type(name(), "  api-rubric ");
    type(body(), "Flag it");
    fireEvent.click(button("Save skill"));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills/sk9"));
    expect(http.sent("POST", "/skills")[0]!.body).toEqual({
      name: "api-rubric",
      description: "",
      type: "custom",
      body: "Flag it",
      enabled: true,
    });
  });

  it("shows a taken name inline and keeps the form", async () => {
    api({
      "POST /skills": () => ({
        status: 409,
        body: { error: { code: "skill_name_taken", message: "taken" } },
      }),
    });
    renderWithProviders(<ConfigTab />);
    type(name(), "dup");
    type(body(), "Flag it");
    fireEvent.click(button("Save skill"));
    expect(await screen.findByText("A skill with this name already exists.")).toBeInTheDocument();
    expect(name()).toHaveValue("dup");
    expect(name()).toHaveAttribute("aria-invalid", "true");
    expect(name()).toHaveAccessibleDescription("A skill with this name already exists.");
    expect(push).not.toHaveBeenCalled();
  });

  it("deletes only after confirmation", async () => {
    const http = api({ "DELETE /skills/sk1": () => ({ body: { ok: true } }) });
    renderWithProviders(<ConfigTab skill={SKILL} />);
    fireEvent.click(button("Delete skill"));
    expect(http.sent("DELETE", "/skills/sk1")).toHaveLength(0);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills"));
    expect(http.sent("DELETE", "/skills/sk1")).toHaveLength(1);
  });
});
