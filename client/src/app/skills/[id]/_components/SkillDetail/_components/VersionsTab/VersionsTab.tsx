"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { Skill, SkillVersion } from "@devdigest/shared";
import { formatDay } from "@/lib/format";
import { useRestoreSkillVersion, useSkillVersions } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { ConfirmDialog } from "@/app/skills/_components/ConfirmDialog";
import { useSkillDraft } from "@/app/skills/_components/skill-draft";
import { DiffDialog } from "./_components/DiffDialog";
import { s } from "./styles";

export function VersionsTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const { data: versions, isLoading, refetch } = useSkillVersions(skill.id);
  const restore = useRestoreSkillVersion();
  const draft = useSkillDraft(skill.id);
  const [diffing, setDiffing] = React.useState<SkillVersion | null>(null);
  const [restoring, setRestoring] = React.useState<number | null>(null);

  if (isLoading) {
    return (
      <div style={s.loading}>
        <Skeleton height={52} />
        <Skeleton height={52} />
      </div>
    );
  }
  // A failed background refetch keeps the cached list (and any open dialog) on screen.
  if (!versions) {
    return <ErrorState body={t("versions.loadError")} onRetry={() => void refetch()} />;
  }

  const confirmRestore = (version: number) =>
    restore.mutate(
      { id: skill.id, version },
      {
        onSuccess: () => {
          toast.success(t("versions.restored", { version }));
          setRestoring(null);
        },
        onError: () => setRestoring(null),
      },
    );

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("versions.title")}</h2>
        <Badge>{t("versions.count", { count: versions.length })}</Badge>
      </div>
      <p style={s.explain}>{t("versions.explain")}</p>
      <ul style={s.list}>
        {versions.map((v) => {
          const current = v.version === skill.version;
          return (
            <li key={v.version} aria-current={current ? "true" : undefined} style={s.row(current)}>
              <span className="mono" style={s.chip(current)}>
                {t("preview.version", { version: v.version })}
              </span>
              <div style={s.main}>
                <div style={s.note}>{v.note || t("versions.noNote")}</div>
                <div style={s.date}>{formatDay(v.created_at)}</div>
              </div>
              {current ? (
                <Badge color="var(--ok)" bg="var(--ok-bg)" dot>
                  {t("versions.current")}
                </Badge>
              ) : (
                <div style={s.actions}>
                  <Button
                    kind="ghost"
                    size="sm"
                    icon="Eye"
                    aria-label={t("versions.diffVersion", { version: v.version })}
                    onClick={() => setDiffing(v)}
                  >
                    {t("versions.diff")}
                  </Button>
                  <Button
                    kind="secondary"
                    size="sm"
                    icon="History"
                    aria-label={t("versions.restoreVersion", { version: v.version })}
                    onClick={() => setRestoring(v.version)}
                  >
                    {t("versions.restore")}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {diffing && (
        <DiffDialog
          from={diffing}
          currentVersion={skill.version}
          currentBody={skill.body}
          onClose={() => setDiffing(null)}
        />
      )}
      {restoring != null && (
        <ConfirmDialog
          title={t("versions.restoreTitle", { version: restoring })}
          body={t("versions.restoreBody", { version: restoring })}
          warning={
            draft.body !== undefined && draft.body !== skill.body ? t("versions.restoreDraft") : undefined
          }
          confirmLabel={t("versions.restoreConfirm")}
          cancelLabel={t("versions.cancel")}
          pending={restore.isPending}
          onConfirm={() => confirmRestore(restoring)}
          onClose={() => setRestoring(null)}
        />
      )}
    </div>
  );
}
