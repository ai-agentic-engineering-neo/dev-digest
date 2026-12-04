/* VersionsTab — body history (one snapshot per body change). Pick a version
   to see what changed (line diff against the previous version, or any other
   version) or its full content. "Restore" saves that body as a NEW version,
   so history is never rewritten. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Markdown, SelectInput, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkillVersion, useSkillVersions, useUpdateSkill } from "../../../../../../lib/hooks/skills";
import { useToast } from "../../../../../../lib/toast";
import { BodyDiff } from "./_components/BodyDiff";
import { sortNewestFirst } from "./helpers";
import { s } from "./styles";

type Mode = "changes" | "content";

export function VersionsTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const { data, isLoading, isError, refetch } = useSkillVersions(skill.id);
  const versions = sortNewestFirst(data ?? []);

  const [selected, setSelected] = React.useState<number | null>(null);
  const [compareTo, setCompareTo] = React.useState<number | null>(null);
  const [mode, setMode] = React.useState<Mode>("changes");

  // Default to the newest version, compared with the one before it.
  const current = selected ?? versions[0]?.version ?? null;
  const previous = versions.find((v) => current != null && v.version < current)?.version ?? null;
  const base = compareTo != null && compareTo !== current ? compareTo : previous;

  const sel = useSkillVersion(skill.id, current);
  const other = useSkillVersion(skill.id, base);
  const update = useUpdateSkill();

  React.useEffect(() => {
    setSelected(null);
    setCompareTo(null);
  }, [skill.id]);

  const pick = (v: number) => {
    setSelected(v);
    setCompareTo(null);
  };

  const restore = () => {
    if (!sel.data) return;
    const from = sel.data.version;
    update.mutate(
      { id: skill.id, patch: { body: sel.data.body } },
      {
        onSuccess: (updated) => {
          toast.success(t("versions.restoredToast", { from, to: updated.version }));
          setSelected(null);
        },
      },
    );
  };

  // Diff always reads older → newer, whichever side the user picked.
  const older = sel.data && other.data ? (other.data.version < sel.data.version ? other.data : sel.data) : null;
  const newer = sel.data && other.data ? (other.data.version < sel.data.version ? sel.data : other.data) : null;

  return (
    <div style={s.wrap}>
      <h2 style={s.h2}>{t("versions.title")}</h2>
      <p style={s.subtitle}>{t("versions.subtitle")}</p>
      {isLoading && <Skeleton height={120} />}
      {isError && <ErrorState body={t("versions.loadError")} onRetry={() => refetch()} />}
      {!isLoading && !isError && versions.length === 0 && <div style={s.muted}>{t("versions.empty")}</div>}
      {versions.length > 0 && (
        <div style={s.layout}>
          <ul style={s.list}>
            {versions.map((v) => (
              <li key={v.version}>
                <button
                  type="button"
                  onClick={() => pick(v.version)}
                  aria-pressed={current === v.version}
                  style={s.item(current === v.version)}
                >
                  <span className="mono" style={s.versionNum}>
                    v{v.version}
                  </span>
                  {v.version === skill.version && <span style={s.current}>{t("versions.current")}</span>}
                  <span style={s.date}>{new Date(v.created_at).toLocaleString()}</span>
                </button>
              </li>
            ))}
          </ul>

          <div style={s.viewer}>
            <div style={s.toolbar}>
              <div style={s.segment} role="tablist">
                {(["changes", "content"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => setMode(m)}
                    style={s.segmentBtn(mode === m)}
                  >
                    {t(`versions.mode.${m}`)}
                  </button>
                ))}
              </div>
              {mode === "changes" && versions.length > 1 && (
                <label style={s.compare}>
                  {t("versions.compareWith")}
                  <SelectInput
                    value={base != null ? String(base) : ""}
                    onChange={(v) => setCompareTo(Number(v))}
                    options={versions
                      .filter((v) => v.version !== current)
                      .map((v) => ({ value: String(v.version), label: `v${v.version}` }))}
                    mono
                  />
                </label>
              )}
              {current != null && current !== skill.version && (
                <div style={s.restore}>
                  <Button kind="secondary" size="sm" icon="History" onClick={restore} disabled={update.isPending || !sel.data}>
                    {update.isPending ? t("versions.restoring") : t("versions.restore")}
                  </Button>
                </div>
              )}
            </div>

            {sel.isLoading && <Skeleton height={160} />}

            {mode === "content" && sel.data && <Markdown>{sel.data.body}</Markdown>}

            {mode === "changes" && sel.data && base == null && (
              <div style={s.muted}>{t("versions.firstVersion")}</div>
            )}
            {mode === "changes" && base != null && other.isLoading && <Skeleton height={160} />}
            {mode === "changes" && older && newer && (
              <>
                <div className="mono" style={s.range}>
                  v{older.version} → v{newer.version}
                </div>
                <BodyDiff oldText={older.body} newText={newer.body} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
