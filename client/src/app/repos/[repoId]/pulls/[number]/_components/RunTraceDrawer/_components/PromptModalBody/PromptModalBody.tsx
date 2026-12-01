/* PromptModalBody — dialog body of a prompt block: line search, the (filtered) monospace text with
   matches highlighted, and Copy. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon } from "@devdigest/ui";
import { matchingLines, splitMatches } from "../../helpers";
import { s } from "../../styles";

export function PromptModalBody({ text, copied, onCopy }: { text: string; copied: boolean; onCopy: () => void }) {
  const t = useTranslations("runs");
  const [query, setQuery] = React.useState("");
  const q = query.trim();
  const shown = matchingLines(text || "—", q);
  return (
    <>
      <div style={s.searchWrap}>
        <div style={s.searchBox}>
          <Icon.Search size={15} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("trace.prompt.search")}
            aria-label={t("trace.prompt.search")}
            style={s.searchInput}
          />
          {q && (
            <>
              <span className="tnum" aria-live="polite" style={s.searchCount}>
                {t("trace.prompt.matches", { count: shown.length })}
              </span>
              <button
                type="button"
                aria-label={t("trace.prompt.clearSearch")}
                onClick={() => setQuery("")}
                style={s.searchClear}
              >
                <Icon.X size={14} />
              </button>
            </>
          )}
        </div>
      </div>
      <pre className="mono" style={s.dialogPre}>
        {shown.length === 0 ? (
          <span style={s.noMatches}>{t("trace.prompt.noMatches", { q })}</span>
        ) : (
          shown.map(({ number, text: line }) => (
            <div key={number}>
              {splitMatches(line, q).map((part, j) =>
                part.match ? (
                  <mark key={j} style={s.mark}>
                    {part.text}
                  </mark>
                ) : (
                  part.text
                ),
              )}
              {line === "" && " "}
            </div>
          ))
        )}
      </pre>
      <div style={s.dialogActions}>
        <Button kind="secondary" size="sm" icon={copied ? "Check" : "Copy"} onClick={onCopy}>
          {copied ? t("drawer.copied") : t("trace.prompt.copy")}
        </Button>
      </div>
    </>
  );
}
