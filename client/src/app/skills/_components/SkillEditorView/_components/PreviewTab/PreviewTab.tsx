/* PreviewTab — the skill as it renders (markdown) and exactly as the agent
   receives it (the prompt block from the server + its token cost). */
"use client";

import { useTranslations } from "next-intl";
import { Badge, ErrorState, Markdown, SectionLabel, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkillStats } from "@/lib/hooks/skills";
import { formatTokenCount } from "@/lib/format";

export function PreviewTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const { data: stats, isLoading, isError, refetch } = useSkillStats(skill.id);

  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-6">
      {!skill.enabled && (
        <div className="rounded-md border border-warn bg-warn-bg px-3 py-2 text-[12.5px] text-text-secondary">
          {t("previewTab.disabledNotice")}
        </div>
      )}

      <section>
        <SectionLabel icon="Eye">{t("previewTab.rendered")}</SectionLabel>
        <div className="rounded-lg border border-border bg-bg-elevated p-5 text-sm" data-testid="skill-body-preview">
          <Markdown>{skill.body}</Markdown>
        </div>
      </section>

      <section>
        <SectionLabel
          icon="FileText"
          right={
            stats && (
              <Badge color="var(--accent-text)" bg="var(--accent-bg)" mono>
                {t("previewTab.tokens", { tokens: formatTokenCount(stats.tokens) })}
              </Badge>
            )
          }
        >
          {t("previewTab.promptBlock")}
        </SectionLabel>
        <p className="mb-2 text-[12px] text-text-muted">{t("previewTab.promptBlockHint")}</p>
        {isLoading && <Skeleton height={200} />}
        {isError && <ErrorState body={t("previewTab.loadError")} onRetry={() => refetch()} />}
        {stats && (
          <pre
            className="max-h-[520px] overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-bg-surface p-4 font-mono text-[12px] leading-relaxed text-text-primary"
            data-testid="skill-prompt-block"
          >
            {stats.prompt_block}
          </pre>
        )}
      </section>
    </div>
  );
}
