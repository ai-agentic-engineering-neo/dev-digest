import { getRequestConfig } from "next-intl/server";
import { LOCALE, loadMessages } from "./load-messages";

/**
 * i18n config (next-intl, single locale `en`, no locale routing).
 *
 * Messages are split per feature namespace under `messages/<locale>/<ns>.json`
 * and merged by `loadMessages` into `{ [ns]: {...} }`. Feature agents add their
 * own `messages/en/<feature>.json` without touching shared code — no contention.
 * Use it via `useTranslations("<ns>")` (client) or `getTranslations("<ns>")`.
 */
export { LOCALE, loadMessages };

export default getRequestConfig(async () => ({
  locale: LOCALE,
  messages: loadMessages(LOCALE),
}));
