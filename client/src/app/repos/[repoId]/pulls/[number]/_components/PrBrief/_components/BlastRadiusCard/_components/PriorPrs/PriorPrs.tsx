"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Avatar, Badge, Icon } from "@devdigest/ui";
import { githubPrUrl } from "@/lib/github-urls";
import { usePriorPrs } from "@/lib/hooks/blast";
import { mergedDate } from "./helpers";

/** Collapsible "Prior PRs touching these files" list (merged PRs from GitHub). */
export function PriorPrs({ prId, repoFullName }: { prId: string; repoFullName: string | null }) {
  const t = useTranslations("blast.history");
  const [open, setOpen] = React.useState(false);
  const { data, isLoading, isError } = usePriorPrs(prId);
  const history = data?.history ?? [];

  let body: React.ReactNode;
  if (isLoading) body = <div className="px-3.5 py-2 text-xs text-text-muted">{t("loading")}</div>;
  else if (isError) body = <div className="px-3.5 py-2 text-xs text-text-muted">{t("unavailable")}</div>;
  else if (history.length === 0) body = <div className="px-3.5 py-2 text-xs text-text-muted">{t("empty")}</div>;
  else
    body = history.map((h, i) => (
      <div key={h.pr_number} className="flex gap-3 px-3.5 py-2.5 border-b border-border last:border-b-0">
        <div className="flex flex-col items-center pt-1.5">
          <span className="size-2 rounded-full bg-text-muted" />
          {i < history.length - 1 && <span className="w-px flex-1 bg-border" />}
        </div>
        <div className="min-w-0 flex flex-col gap-1">
          <div className="flex items-baseline gap-2">
            {repoFullName ? (
              <a
                href={githubPrUrl(repoFullName, h.pr_number)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-xs text-accent-text"
              >
                #{h.pr_number}
              </a>
            ) : (
              <span className="font-mono text-xs text-accent-text">#{h.pr_number}</span>
            )}
            <span className="text-[13px] font-semibold">{h.title}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11.5px] text-text-muted">
            <Avatar name={h.author} size={15} />
            {h.author}
            <span>·</span>
            {t("merged", { date: mergedDate(h.merged_at) })}
          </div>
          <div className="font-mono text-[11px] text-text-muted">
            {t("overlap", { count: h.files_overlap.length })}: {h.files_overlap.join(", ")}
          </div>
          {h.notes && <div className="text-[12.5px] text-text-secondary">{h.notes}</div>}
        </div>
      </div>
    ));

  return (
    <div className="border border-border rounded-[7px] overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-2 w-full px-3 py-[9px] text-left ${open ? "bg-bg-surface" : ""}`}
      >
        <Icon.History size={14} className="text-text-muted" />
        <span className="text-[12.5px] font-semibold">{t("title")}</span>
        {data && <Badge>{history.length}</Badge>}
        <Icon.ChevronDown size={14} className={`ml-auto text-text-muted ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="border-t border-border py-1">{body}</div>}
    </div>
  );
}
