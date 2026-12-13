import type { AbstractIntlMessages } from "next-intl";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The single UI locale (no locale routing). */
export const LOCALE = "en";

/**
 * Load every feature namespace under `messages/<locale>/<ns>.json` and merge
 * them into `{ [ns]: {...} }`. Shared by the next-intl request config and the
 * test render helper, so tests see exactly the messages the app does.
 * Paths resolve from `process.cwd()` — the `client/` package root.
 */
export function loadMessages(locale: string): AbstractIntlMessages {
  const dir = join(process.cwd(), "messages", locale);
  const messages: Record<string, AbstractIntlMessages> = {};

  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".json")) continue;

    const namespace = file.replace(/\.json$/, "");
    messages[namespace] = JSON.parse(readFileSync(join(dir, file), "utf8")) as AbstractIntlMessages;
  }

  return messages;
}
