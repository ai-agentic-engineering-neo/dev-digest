/* PriorPrs — collapsible "Prior PRs touching these files": merged PRs that touched the same files,
   read from GitHub by the server. Titles, authors and paths are rendered as text. */
"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import { formatDay } from "@/lib/format";
import { githubPrUrl } from "@/lib/github-urls";
import { usePrPriorPulls } from "@/lib/hooks/blast";
import { s } from "./styles";

interface PriorPrsProps {
  prId: string | null;
  /** The PR data's `dataUpdatedAt`: the history is read once the PR is stored. */
  prUpdatedAt: number;
  repoFullName: string | null;
}

export function PriorPrs({ prId, prUpdatedAt, repoFullName }: PriorPrsProps) {
  const t = useTranslations("blast");
  const [open, setOpen] = useState(false);
  const query = usePrPriorPulls(prId, prUpdatedAt);
  const items = query.data?.history ?? [];
  const noToken = query.error instanceof ApiError && query.error.code === "github_unavailable";
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;

  return (
    <div style={s.root}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={s.toggle}>
        <Chevron size={14} aria-hidden="true" />
        <span>{t("prior.title")}</span>
        {query.data && <Badge>{items.length}</Badge>}
      </button>
      {open && (
        <>
          {query.error ? (
            <div style={s.status}>
              <span>{noToken ? t("prior.noToken") : t("prior.unavailable")}</span>
              {!noToken && (
                <Button size="sm" icon="RefreshCw" onClick={() => void query.refetch()}>
                  {t("prior.retry")}
                </Button>
              )}
            </div>
          ) : query.data ? (
            items.length === 0 ? (
              <span style={s.note}>{t("prior.empty")}</span>
            ) : (
              <ul style={s.list}>
                {items.map((pr) => (
                  <li key={pr.pr_number} style={s.item}>
                    {repoFullName ? (
                      <a href={githubPrUrl(repoFullName, pr.pr_number)} target="_blank" rel="noopener noreferrer" style={s.link}>
                        #{pr.pr_number} {pr.title}
                      </a>
                    ) : (
                      <span style={s.title}>
                        #{pr.pr_number} {pr.title}
                      </span>
                    )}
                    <span style={s.meta}>
                      {t("prior.meta", { author: pr.author, date: formatDay(pr.merged_at) })}
                      {" · "}
                      {t("prior.overlap", { count: pr.files_overlap.length })}
                    </span>
                    <div style={s.files}>
                      {pr.files_overlap.map((file) => (
                        <code key={file} style={s.file}>
                          {file}
                        </code>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <span style={s.note} aria-busy="true">
              {t("prior.loading")}
            </span>
          )}
        </>
      )}
    </div>
  );
}
