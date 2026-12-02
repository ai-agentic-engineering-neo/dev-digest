"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { SmartDiffRole } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import type { DiffCommentApi, FileAnnotations } from "@/components/diff-viewer";
import type { JoinedGroup } from "../../helpers";
import { DiffGroup } from "../DiffGroup";

/** Groups in server (display) order; the out-of-sync notice replaces nothing — the caller shows it. */
export function SmartDiffView({
  groups,
  openCounts,
  openGroups,
  onToggleGroup,
  fileOpen,
  onFileOpenChange,
  onSetAllFiles,
  commenting,
  annotationsFor,
  headerExtraFor,
}: {
  groups: JoinedGroup[];
  openCounts: Record<SmartDiffRole, number>;
  openGroups: ReadonlySet<SmartDiffRole>;
  onToggleGroup: (role: SmartDiffRole) => void;
  fileOpen: Readonly<Record<string, boolean>>;
  onFileOpenChange: (path: string, open: boolean) => void;
  onSetAllFiles: (paths: string[], open: boolean) => void;
  commenting?: DiffCommentApi;
  annotationsFor: (file: PrFile) => FileAnnotations | undefined;
  headerExtraFor: (file: PrFile) => React.ReactNode;
}) {
  const t = useTranslations("prReview.smartDiff");
  return (
    <div role="list" aria-label={t("groupedByRole")} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {groups.map((g) => (
        <div role="listitem" key={g.role}>
          <DiffGroup
            role={g.role}
            files={g.files}
            openFindingFiles={openCounts[g.role]}
            open={openGroups.has(g.role)}
            onToggle={onToggleGroup}
            fileOpen={fileOpen}
            onFileOpenChange={onFileOpenChange}
            onSetAllFiles={onSetAllFiles}
            commenting={commenting}
            annotationsFor={annotationsFor}
            headerExtraFor={headerExtraFor}
          />
        </div>
      ))}
    </div>
  );
}
