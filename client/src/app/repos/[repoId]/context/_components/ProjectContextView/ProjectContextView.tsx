/* ProjectContextView — the body of /repos/:repoId/context: a full-height side
   panel with the document tree and a filter, the selected document beside it. The open
   document lives in `?path=`. Data: hooks in src/lib/hooks/context.ts. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, IconBtn, Skeleton } from "@devdigest/ui";
import type { Repo } from "@devdigest/shared";
import { useRepoContextDocs } from "@/lib/hooks/context";
import { queryKeys } from "@/lib/hooks/query-keys";
import { allFolderPaths, filteredTree, folderPathsOf, selectedDoc, type Selection } from "../../helpers";
import { PATH_PARAM } from "../../constants";
import { DocTree } from "../DocTree";
import { DocPane } from "../DocPane";
import { s } from "./styles";

export function ProjectContextView({
  repoId,
  repo,
  reposLoaded,
}: {
  repoId: string;
  repo: Repo | null;
  reposLoaded: boolean;
}) {
  const t = useTranslations("context");
  const router = useRouter();
  const pathParam = useSearchParams().get(PATH_PARAM);
  const qc = useQueryClient();
  const listing = useRepoContextDocs(reposLoaded ? repoId : null);
  const [query, setQuery] = React.useState("");
  const [opened, setOpened] = React.useState<ReadonlySet<string>>(new Set());

  const documents = listing.data?.documents ?? [];
  const selection: Selection = listing.data ? selectedDoc(documents, pathParam) : { kind: "none" };
  const selectedPath = selection.kind === "doc" ? selection.doc.path : null;

  // Open the folders of the selected document (a URL, default or click selection).
  React.useEffect(() => {
    if (!selectedPath) return;
    const ancestors = folderPathsOf(selectedPath);
    setOpened((prev) => (ancestors.every((p) => prev.has(p)) ? prev : new Set([...prev, ...ancestors])));
  }, [selectedPath]);

  const tree = filteredTree(documents, query);
  const filtering = query.trim() !== "";
  const expanded = filtering ? new Set(allFolderPaths(tree)) : opened;

  const toggleFolder = (path: string) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  const select = (path: string) =>
    router.replace(`/repos/${repoId}/context?${PATH_PARAM}=${encodeURIComponent(path)}`);
  // Refetch the listing and the open document; never starts a resync.
  const refresh = () => {
    qc.invalidateQueries({ queryKey: queryKeys.contextDocs(repoId) });
    if (selectedPath) qc.invalidateQueries({ queryKey: queryKeys.contextFile(repoId, selectedPath) });
  };

  const data = listing.data;
  const globs = data?.globs ?? [];

  let list: React.ReactNode;
  if (!reposLoaded || !repo || listing.isLoading) list = <Skeleton height={160} />;
  else if (listing.isError) list = <ErrorState body={t("loadError")} onRetry={() => listing.refetch()} />;
  else if (!data) list = null;
  else if (data.reason === "no_clone")
    list = <EmptyState icon="Folder" title={t("noClone.title")} body={t("noClone.body")} />;
  else if (data.documents.length === 0)
    list = <EmptyState icon="Folder" title={t("empty.title")} body={t("empty.body", { roots: globs.join(", ") })} />;
  else
    list = (
      <>
        {data.truncated && <p style={s.notice}>{t("truncated")}</p>}
        {tree.length === 0 ? (
          <p style={s.notice}>{t("noMatch", { q: query.trim() })}</p>
        ) : (
          <nav aria-label={t("list")}>
            <DocTree
              nodes={tree}
              expanded={expanded}
              onToggleFolder={toggleFolder}
              selectedPath={selectedPath}
              onSelect={select}
            />
          </nav>
        )}
      </>
    );

  return (
    <div style={s.page}>
      <aside style={s.left}>
        <div style={s.header}>
          <span style={s.label}>{t("page.crumbContext")}</span>
          <h1 style={s.repoName}>{repo?.full_name ?? ""}</h1>
          {globs.length > 0 && (
            <ul aria-label={t("page.headerGlobs")} style={s.globs}>
              {globs.map((g) => (
                <li key={g} style={s.glob}>
                  {g}
                </li>
              ))}
            </ul>
          )}
          <div style={s.toolbar}>
            <input
              type="text"
              style={s.filter}
              aria-label={t("page.filterLabel")}
              placeholder={t("filterPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <IconBtn icon="RefreshCw" label={t("page.refresh")} onClick={refresh} />
          </div>
        </div>
        <div style={s.list}>{list}</div>
      </aside>
      <div style={s.right}>
        <DocPane repoId={repoId} selection={selection} />
      </div>
    </div>
  );
}
