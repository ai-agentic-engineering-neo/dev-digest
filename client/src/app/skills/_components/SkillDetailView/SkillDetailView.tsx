"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { useSkill } from "../../../../lib/hooks/skills";
import { ApiError } from "../../../../lib/api";
import { SkillsLayout } from "../SkillsLayout";
import { SkillDetail, SKILL_TAB_KEYS } from "../SkillDetail";
import { s } from "./styles";

/** /skills/:id: list + the selected skill's tabs (tab in ?tab=). */
export function SkillDetailView() {
  const t = useTranslations("skills");
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { data: skill, isLoading, isError, error, refetch } = useSkill(id);

  const raw = search.get("tab") ?? "";
  const tab = SKILL_TAB_KEYS.includes(raw) ? raw : "config";
  const setTab = (next: string) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", next);
    router.replace(`/skills/${id}?${sp.toString()}`);
  };

  const crumb = [
    { label: t("page.crumbLab") },
    { label: t("page.crumbSkills"), href: "/skills" },
    { label: skill?.name ?? "…" },
  ];

  return (
    <SkillsLayout crumb={crumb} activeId={id} tab={tab}>
      {isLoading && (
        <div style={s.loading}>
          <Skeleton height={24} width={240} />
          <Skeleton height={200} />
        </div>
      )}
      {!isLoading && (isError || !skill) && (
        <ErrorState
          title={error instanceof ApiError && error.status === 404 ? t("detail.notFound.title") : undefined}
          body={
            error instanceof ApiError && error.status === 404 ? t("detail.notFound.body") : t("detail.loadError")
          }
          onRetry={() => refetch()}
        />
      )}
      {skill && <SkillDetail skill={skill} tab={tab} onTab={setTab} />}
    </SkillsLayout>
  );
}
