/* Shared test render helper (Testing Library "custom render" pattern).
   Wraps the UI in the app's providers so tests don't each rebuild them:
   - NextIntlClientProvider with ALL message namespaces, loaded the same way
     the app loads them (src/i18n/load-messages.ts)
   - a fresh QueryClientProvider per render (no retries), so tests stay isolated */
import type { ReactElement } from "react";
import { render, type RenderResult } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LOCALE, loadMessages } from "@/i18n/load-messages";

const messages = loadMessages(LOCALE);

/** A message string by dotted path ("settings.apiKeys.placeholder"), for assertions. */
export function getMessage(path: string): string {
  const value = path
    .split(".")
    .reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], messages);

  if (typeof value !== "string") throw new Error(`No message at "${path}"`);

  return value;
}

export function renderWithProviders(ui: ReactElement): RenderResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale={LOCALE} messages={messages}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
