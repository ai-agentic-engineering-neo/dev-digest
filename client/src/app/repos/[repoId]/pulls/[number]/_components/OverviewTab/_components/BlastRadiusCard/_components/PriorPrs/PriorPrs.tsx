/* PriorPrs — earlier PRs that touched the same files. Loaded only once the
   accordion is opened: the route makes many GitHub calls. */
"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge, Skeleton } from "@devdigest/ui";
import { usePriorPrs } from "@/lib/hooks/blast";
import { mergedDate, priorHref } from "./helpers";
import { s } from "./styles";

interface PriorPrsProps {
  prId: string;
  repoFullName: string | null;
}

export function PriorPrs({ prId, repoFullName }: PriorPrsProps) {
  const t = useTranslations("blast");
  const [open, setOpen] = useState(false);
  const { data, isLoading, isError } = usePriorPrs(open ? prId : null);
  const items = data?.items ?? [];

  return (
    <details style={s.wrap} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary style={s.summary}>
        {t("prior.title")}
        {data && <Badge>{t("prior.count", { count: items.length })}</Badge>}
      </summary>
      {open && isLoading && (
        <div role="status" aria-label={t("prior.loading")}>
          <Skeleton height={40} />
        </div>
      )}
      {open && isError && (
        <div role="alert" style={s.error}>
          {t("prior.error")}
        </div>
      )}
      {data && items.length === 0 && <div style={s.note}>{t("prior.empty")}</div>}
      {items.length > 0 && (
        <ul style={s.list}>
          {items.map((p) => {
            const href = priorHref(repoFullName, p.number);
            const text = t("prior.item", {
              number: p.number,
              title: p.title,
              author: p.author,
              date: mergedDate(p.merged_at) ?? t("prior.unmerged"),
            });
            return (
              <li key={p.number}>
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" style={s.link}>
                    {text}
                  </a>
                ) : (
                  text
                )}
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}
