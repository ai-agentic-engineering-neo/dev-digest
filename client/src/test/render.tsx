/* Shared harness for component tests that talk to the API through the real hooks: messages,
   a query client, toasts, and a `fetch` stub that records every request.
   The stub instead of MSW is deliberate: `lib/api.ts` is the only `fetch` caller, and this avoids
   a new dependency. */
import React from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { vi } from "vitest";
import { ToastProvider } from "@/lib/toast";
import agents from "../../messages/en/agents.json";
import skills from "../../messages/en/skills.json";
import conventions from "../../messages/en/conventions.json";
import brief from "../../messages/en/brief.json";
import blast from "../../messages/en/blast.json";

export function renderWithProviders(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ agents, skills, conventions, brief, blast }}>
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

export interface ApiRequest {
  method: string;
  path: string;
  body: unknown;
}

export interface ApiReply {
  status?: number;
  body: unknown;
}

/** A route handler returns the reply, or a promise of it (to hold a request open). */
export type ApiHandler = (req: ApiRequest) => ApiReply | Promise<ApiReply>;

/** Stub `fetch` with routes keyed `"METHOD /path"`; an unlisted route answers 404. */
export function mockApi(routes: Record<string, ApiHandler>) {
  const requests: ApiRequest[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const req: ApiRequest = {
        method: init?.method ?? "GET",
        path: new URL(url).pathname,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      };
      requests.push(req);
      const handler = routes[`${req.method} ${req.path}`];
      const reply: ApiReply = handler
        ? await handler(req)
        : { status: 404, body: { error: { code: "not_found", message: "No such route" } } };
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
    }),
  );
  return {
    requests,
    sent: (method: string, path: string) =>
      requests.filter((r) => r.method === method && r.path === path),
  };
}
