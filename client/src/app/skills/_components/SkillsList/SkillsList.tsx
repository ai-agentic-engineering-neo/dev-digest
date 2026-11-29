"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { SkillListItem } from "@devdigest/shared";
import { SkillCard } from "../SkillCard";
import { filterSkills } from "./helpers";
import { s } from "./styles";

export function SkillsList({
  skills,
  isLoading,
  isError,
  activeId,
  onRetry,
  onSelect,
  onToggle,
  onCreate,
  onImport,
}: {
  skills: SkillListItem[];
  isLoading?: boolean;
  isError?: boolean;
  activeId?: string;
  onRetry: () => void;
  onSelect: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onCreate: () => void;
  onImport: () => void;
}) {
  const t = useTranslations("skills");
  const [search, setSearch] = React.useState("");
  const shown = filterSkills(skills, search);

  return (
    <>
      <div style={s.head}>
        <div style={s.titleRow}>
          <h1 style={s.h1}>{t("page.heading")}</h1>
          <Dropdown
            width={220}
            align="right"
            trigger={
              <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
                {t("page.addSkill")}
              </Button>
            }
            items={[
              { label: t("page.menu.fromFile"), icon: "Upload", onClick: onImport },
              { divider: true },
              { label: t("page.menu.fromScratch"), icon: "Edit", onClick: onCreate },
            ]}
          />
        </div>
        <div style={s.search}>
          <Icon.Search size={13} style={s.searchIcon} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("page.searchPlaceholder")}
            aria-label={t("page.searchPlaceholder")}
            style={s.searchInput}
          />
        </div>
      </div>
      <div style={s.list}>
        {isLoading && (
          <div style={s.skeletons}>
            <Skeleton height={100} />
            <Skeleton height={100} />
            <Skeleton height={100} />
          </div>
        )}
        {isError && <ErrorState body={t("page.loadError")} onRetry={onRetry} />}
        {/* Always mounted: a live region announces only what changes inside it. */}
        <div aria-live="polite">
          {!isLoading && !isError && shown.length === 0 && (
            <p style={s.note}>{skills.length === 0 ? t("page.empty.title") : t("page.noMatch")}</p>
          )}
        </div>
        {shown.map((skill) => (
          <SkillCard
            key={skill.id}
            skill={skill}
            active={skill.id === activeId}
            onClick={() => onSelect(skill.id)}
            onToggle={(enabled) => onToggle(skill.id, enabled)}
          />
        ))}
      </div>
    </>
  );
}
