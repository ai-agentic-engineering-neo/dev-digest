import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/settings.json";
import { api } from "@/lib/api";
import { SettingsIntentSources } from "./SettingsIntentSources";

/** Each edit PUTs the whole allowlist, so edits must be serialised (no lost entries). */

type Deferred = { resolve: () => void; reject: (e: Error) => void; list: string[] };
let pending: Deferred[] = [];

function mockPut() {
  vi.spyOn(api, "put").mockImplementation(
    (_path: string, body: unknown) =>
      new Promise((resolve, reject) => {
        const list = (body as { intent_url_allowlist: string[] }).intent_url_allowlist;
        pending.push({
          list,
          resolve: () => resolve({ intent_url_allowlist: list } as never),
          reject,
        });
      }),
  );
}

async function renderView(initial: string[] = []) {
  vi.spyOn(api, "get").mockResolvedValue({ intent_url_allowlist: initial } as never);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ settings: messages }}>
        <SettingsIntentSources />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  await screen.findByPlaceholderText(messages.intentSources.placeholder);
}

const input = () => screen.getByPlaceholderText(messages.intentSources.placeholder) as HTMLInputElement;
const type = (v: string) => fireEvent.change(input(), { target: { value: v } });
const enter = () => fireEvent.keyDown(input(), { key: "Enter" });
const puts = (n: number) => waitFor(() => expect(api.put).toHaveBeenCalledTimes(n));
const addBtn = () => screen.getByRole("button", { name: messages.intentSources.add });

beforeEach(() => {
  pending = [];
  mockPut();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SettingsIntentSources concurrency", () => {
  it("does not start a second PUT on repeated Enter before the first settles", async () => {
    await renderView();
    type("a.com");
    // two synchronous calls inside one render: only a ref guard can stop the second
    enter();
    enter();
    await puts(1);
    await act(async () => {});
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(input().disabled).toBe(true);
    expect(addBtn()).toBeDisabled();
  });

  it("blocks Remove while an add is in flight", async () => {
    await renderView(["x.com"]);
    type("a.com");
    enter();
    const remove = screen.getByRole("button", { name: "Remove x.com" });
    expect(remove).toBeDisabled();
    fireEvent.click(remove);
    await puts(1);
    await act(async () => {});
    expect(api.put).toHaveBeenCalledTimes(1);
  });

  it("builds the next add from the confirmed list, keeping both domains", async () => {
    await renderView();
    type("a.com");
    enter();
    await puts(1);
    await act(async () => pending[0]!.resolve());
    await waitFor(() => expect(input().disabled).toBe(false));
    expect(input().value).toBe("");

    type("b.com");
    enter();
    await puts(2);
    expect(pending[1]!.list).toEqual(["a.com", "b.com"]);
  });

  it("unlocks after a failure, keeps the draft and saved hosts, and allows a retry", async () => {
    await renderView(["x.com"]);
    type("a.com");
    enter();
    await puts(1);
    await act(async () => pending[0]!.reject(new Error("boom")));
    await waitFor(() => expect(input().disabled).toBe(false));
    expect(input().value).toBe("a.com");
    expect(screen.getByText("x.com")).toBeInTheDocument();

    enter();
    await puts(2);
    expect(pending[1]!.list).toEqual(["x.com", "a.com"]);
  });
});
