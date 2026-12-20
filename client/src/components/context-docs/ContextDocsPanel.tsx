/* ContextDocsPanel — the Context tab of an agent or a skill: the active
   repository's project documents, which of them the owner attaches (ordered),
   which an agent inherits from its skills, and the token total. Shared by
   /agents/[id] and /skills. Data: hooks in src/lib/hooks/context.ts. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Repo } from "@devdigest/shared";
import {
  useAgentContext,
  useRepoContextDocs,
  useSkillContext,
} from "@/lib/hooks/context";
import { dirName, fileName, filterDocs } from "@/lib/context-docs";
import { canMove, moveItem } from "@/lib/list-order";
import { useActiveRepo } from "@/lib/repo-context";
import { IMPORT_ROUTE, PROJECT_CONTEXT_MAX_TOKENS } from "./constants";
import {
  effectiveTokenTotal,
  isOverBudget,
  missingPaths,
  serializeAs,
  togglePath,
} from "./helpers";
import { useAttachmentSave } from "./useAttachmentSave";
import { ContextDocRow } from "./_components/ContextDocRow";
import { ContextDocPreview } from "./_components/ContextDocPreview";
import { s } from "./styles";

type Owner = { kind: "agent" | "skill"; id: string };

export function ContextDocsPanel({ owner }: { owner: Owner }) {
  const t = useTranslations("context");
  const { repoId, activeRepo, reposLoaded } = useActiveRepo();
  if (!reposLoaded) return <Skeleton height={160} />;
  if (!repoId || !activeRepo) {
    return (
      <EmptyState
        icon="Folder"
        title={t("noRepo.title")}
        body={
          <>
            {t("noRepo.body")}{" "}
            <Link href={IMPORT_ROUTE} style={s.link}>
              {t("noRepo.import")}
            </Link>
          </>
        }
      />
    );
  }
  // Keyed by repository: a switch drops the optimistic list and the filter.
  return (
    <PanelBody key={repoId} owner={owner} repoId={repoId} repo={activeRepo} />
  );
}

function PanelBody({
  owner,
  repoId,
  repo,
}: {
  owner: Owner;
  repoId: string;
  repo: Repo;
}) {
  const t = useTranslations("context");
  const listing = useRepoContextDocs(repoId);
  const agentCtx = useAgentContext(
    owner.kind === "agent" ? owner.id : null,
    repoId,
  );
  const skillCtx = useSkillContext(
    owner.kind === "skill" ? owner.id : null,
    repoId,
  );
  const attachment = owner.kind === "agent" ? agentCtx : skillCtx;
  const inherited =
    owner.kind === "agent" ? (agentCtx.data?.inherited ?? []) : [];
  const { paths, save, failed } = useAttachmentSave(
    owner,
    repoId,
    attachment.data?.paths ?? [],
  );
  const [filter, setFilter] = React.useState("");
  const [dragFrom, setDragFrom] = React.useState<number | null>(null);
  const [previewPath, setPreviewPath] = React.useState<string | null>(null);

  if (listing.isLoading || attachment.isLoading)
    return <Skeleton height={160} />;
  if (listing.isError || attachment.isError) {
    return (
      <ErrorState
        body={t("loadError")}
        onRetry={() => {
          listing.refetch();
          attachment.refetch();
        }}
      />
    );
  }
  const data = listing.data;
  if (!data) return null;
  if (data.reason === "no_clone") {
    return (
      <EmptyState
        icon="Folder"
        title={t("noClone.title")}
        body={t("noClone.body")}
      />
    );
  }
  if (data.documents.length === 0 && paths.length === 0) {
    return (
      <EmptyState
        icon="Folder"
        title={t("empty.title")}
        body={t("empty.body", { roots: data.globs.join(", ") })}
      />
    );
  }

  const query = filter.trim().toLowerCase();
  const reorderable = query === "";
  const byPath = new Map(data.documents.map((d) => [d.path, d]));
  const shownPaths = new Set(
    filterDocs(data.documents, filter).map((d) => d.path),
  );
  const missing = new Set(missingPaths(paths, data));
  const visible = (p: string) =>
    missing.has(p) ? p.toLowerCase().includes(query) : shownPaths.has(p);
  const inheritedShown = inherited.filter((i) =>
    i.path.toLowerCase().includes(query),
  );
  const available = filterDocs(data.documents, filter).filter(
    (d) => !paths.includes(d.path),
  );
  const total = effectiveTokenTotal(
    paths,
    inherited.map((i) => i.path),
    data,
  );
  const move = (from: number, to: number) => {
    if (canMove(paths.length, from, to)) save(moveItem(paths, from, to));
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>
          {owner.kind === "skill"
            ? t("skill.header", { n: paths.length })
            : t("header", { repo: repo.full_name })}
        </h2>
        {owner.kind === "agent" && (
          <Badge color="var(--accent-text)" bg="var(--accent-bg)">
            {t("attachedCount", { n: paths.length, m: data.documents.length })}
          </Badge>
        )}
        <div style={s.filter}>
          <Icon.Search size={13} style={s.filterIcon} />
          <input
            aria-label={t("filterPlaceholder")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("filterPlaceholder")}
            style={s.filterInput}
          />
        </div>
      </div>
      {owner.kind === "skill" && <p style={s.note}>{t("skill.inheritNote")}</p>}
      {data.truncated && <p style={s.note}>{t("truncated")}</p>}
      {failed && (
        <p role="alert" style={s.error}>
          {t("saveError")}
        </p>
      )}

      <ul style={s.list} aria-label={t("list")}>
        {paths.map((p, index) =>
          visible(p) ? (
            <ContextDocRow
              key={p}
              path={p}
              name={fileName(p)}
              dir={dirName(p)}
              doc={byPath.get(p)}
              kind={missing.has(p) ? "missing" : "attached"}
              onToggle={() => save(togglePath(paths, p))}
              onDetach={() => save(togglePath(paths, p))}
              onPreview={() => setPreviewPath(p)}
              reorder={{
                enabled: reorderable,
                dragging: dragFrom === index,
                canUp: reorderable && canMove(paths.length, index, index - 1),
                canDown: reorderable && canMove(paths.length, index, index + 1),
                onUp: () => move(index, index - 1),
                onDown: () => move(index, index + 1),
                onDragStart: () => setDragFrom(index),
                onDragEnd: () => setDragFrom(null),
                onDrop: () => {
                  if (dragFrom != null && reorderable) move(dragFrom, index);
                  setDragFrom(null);
                },
              }}
            />
          ) : null,
        )}
        {inheritedShown.map((i) => (
          <ContextDocRow
            key={`inherited:${i.skill_id}:${i.path}`}
            path={i.path}
            name={fileName(i.path)}
            dir={dirName(i.path)}
            doc={byPath.get(i.path)}
            kind="inherited"
            skill={i.skill_name}
            onPreview={() => setPreviewPath(i.path)}
          />
        ))}
        {available.map((d) => (
          <ContextDocRow
            key={d.path}
            path={d.path}
            name={fileName(d.path)}
            dir={dirName(d.path)}
            doc={d}
            kind="available"
            onToggle={() => save(togglePath(paths, d.path))}
            onPreview={() => setPreviewPath(d.path)}
          />
        ))}
      </ul>
      {query !== "" &&
        !paths.some(visible) &&
        inheritedShown.length === 0 &&
        available.length === 0 && (
          <div style={s.muted}>{t("noMatch", { q: filter.trim() })}</div>
        )}

      <div style={s.footer}>
        <span className="mono" style={s.total}>
          {t("totalTokens", { count: total })}
        </span>
        {isOverBudget(total) && (
          <p role="status" style={s.warning}>
            {t("overBudget", { max: PROJECT_CONTEXT_MAX_TOKENS })}
          </p>
        )}
        <span style={s.muted}>{t("untrustedNote")}</span>
        {owner.kind === "skill" && (
          <div style={s.serialize}>
            <div style={s.serializeLabel}>{t("skill.serializesAs")}</div>
            <pre className="mono" style={s.serializePre}>
              {serializeAs(paths)}
            </pre>
          </div>
        )}
      </div>
      <ContextDocPreview
        repoId={repoId}
        path={previewPath}
        onClose={() => setPreviewPath(null)}
      />
    </div>
  );
}
