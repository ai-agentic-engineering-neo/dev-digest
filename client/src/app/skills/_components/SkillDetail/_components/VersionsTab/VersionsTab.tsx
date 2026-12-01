"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { skillVersionsQueryOptions, useUpdateSkill } from "@/lib/hooks/skills";
import { s } from "../../styles";
import { v } from "./styles";

/** Body history. Restore saves the old body as a new version, so history is never rewritten. */
export function VersionsTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const { data: versions, isLoading, isError, refetch } = useQuery(skillVersionsQueryOptions(skill.id));
  const update = useUpdateSkill();

  return (
    <>
      <div style={{ ...s.sectionHead, marginBottom: 0 }}>
        <h2 style={s.h2}>{t("versions.title")}</h2>
        {versions && <Badge>{t("versions.count", { count: versions.length })}</Badge>}
      </div>
      <p style={s.sub}>{t("versions.subtitle")}</p>
      {isLoading && <Skeleton height={64} />}
      {isError && <ErrorState body={t("versions.loadError")} onRetry={() => refetch()} />}
      <div style={v.list}>
        {versions?.map((ver) => (
          <div key={ver.version} style={v.row}>
            <span className="mono" style={v.tag(ver.version === skill.version)}>
              v{ver.version}
            </span>
            <span className="mono" style={v.date}>
              {ver.created_at.slice(0, 10)}
            </span>
            <div style={{ marginLeft: "auto" }}>
              {ver.version === skill.version ? (
                <Badge color="var(--ok)" bg="var(--ok-bg)" dot>
                  {t("versions.current")}
                </Badge>
              ) : (
                <Button
                  size="sm"
                  icon="History"
                  disabled={update.isPending}
                  onClick={() => {
                    if (window.confirm(t("versions.confirmRestore", { version: ver.version }))) {
                      update.mutate({ id: skill.id, patch: { body: ver.body } });
                    }
                  }}
                >
                  {t("versions.restore")}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
