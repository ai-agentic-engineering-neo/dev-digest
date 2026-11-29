/* VersionsTab — the skill's version history (skill_versions snapshots of the
   body). Selecting a version shows its body diffed against the previous one;
   "Restore" saves that body again, which creates a new version. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkillVersions, useUpdateSkill } from "@/lib/hooks/skills";
import { notify } from "@/lib/toast";
import { lineDiff } from "../../helpers";
import { DIFF_CLASS, DIFF_MARK } from "./constants";


export function VersionsTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const { data: versions, isLoading, isError, refetch } = useSkillVersions(skill.id);
  const update = useUpdateSkill();
  const [selected, setSelected] = React.useState<number | null>(null);

  if (isLoading) return <Skeleton height={240} />;
  if (isError) return <ErrorState body={t("versionsTab.loadError")} onRetry={() => refetch()} />;
  if (!versions || versions.length === 0) {
    return <EmptyState icon="GitBranch" title={t("versionsTab.empty")} />;
  }

  const current = versions[0]!;
  const active = versions.find((v) => v.version === selected) ?? current;
  const previous = versions.find((v) => v.version < active.version);
  const diff = previous ? lineDiff(previous.body, active.body) : null;
  const changed = diff?.some((l) => l.kind !== "same") ?? false;
  const isCurrentBody = active.body === skill.body;

  const restore = () =>
    update.mutate(
      { id: skill.id, patch: { body: active.body } },
      {
        onSuccess: (saved) => {
          notify.success(t("versionsTab.restored", { version: active.version, next: saved.version }));
          setSelected(null);
        },
        onError: () => notify.error(t("versionsTab.restoreFailed")),
      },
    );

  return (
    <div className="mx-auto flex max-w-[1000px] gap-5">
      <div className="w-[220px] shrink-0">
        <h2 className="text-base font-bold text-text-primary">{t("versionsTab.title")}</h2>
        <p className="mb-3 mt-1 text-[12px] text-text-muted">{t("versionsTab.hint")}</p>
        <ol className="flex flex-col gap-1">
          {versions.map((v) => (
            <li key={v.version}>
              <button
                type="button"
                onClick={() => setSelected(v.version)}
                aria-current={v.version === active.version ? "true" : undefined}
                className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left text-[12.5px] ${
                  v.version === active.version
                    ? "border-border-strong bg-bg-hover text-text-primary"
                    : "border-transparent text-text-secondary hover:bg-bg-hover"
                }`}
              >
                <span className="font-mono font-semibold">v{v.version}</span>
                {v.version === current.version && <Badge color="var(--ok)">{t("versionsTab.current")}</Badge>}
                <span className="ml-auto text-[11px] text-text-muted">{new Date(v.created_at).toLocaleString()}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="min-w-0 flex-1">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[13px] font-semibold text-text-primary">
            {previous
              ? t("versionsTab.diffTitle", { from: previous.version, to: active.version })
              : t("versionsTab.first")}
          </span>
          <div className="ml-auto">
            <Button
              kind="secondary"
              size="sm"
              icon="History"
              loading={update.isPending}
              disabled={isCurrentBody || update.isPending}
              onClick={restore}
            >
              {update.isPending ? t("versionsTab.restoring") : t("versionsTab.restore")}
            </Button>
          </div>
        </div>
        {previous && !changed && <p className="mb-2 text-[12px] text-text-muted">{t("versionsTab.diffNone")}</p>}
        <pre
          className="max-h-[560px] overflow-auto rounded-lg border border-border bg-bg-surface py-2 font-mono text-[12px] leading-[1.6]"
          data-testid="skill-version-body"
        >
          {(diff ?? active.body.split("\n").map((text) => ({ kind: "same" as const, text }))).map((line, i) => (
            <div key={i} className={`whitespace-pre-wrap px-3 ${DIFF_CLASS[line.kind]}`} data-kind={line.kind}>
              {DIFF_MARK[line.kind]} {line.text}
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}
