"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi } from "@/components/diff-viewer";
import { FileCard } from "@/components/diff-viewer/FileCard";
import { usePrComments, useCreatePrComment, usePrSmartDiff, usePrReviews } from "@/lib/hooks/reviews";
import { notify } from "@/lib/toast";
import type { PrFile, FindingRecord, SmartDiffRole } from "@devdigest/shared";
import type { Severity } from "@/vendor/ui/primitives/tokens";
import { SEV } from "@/vendor/ui/primitives/tokens";

/** Fixed display order for smart-diff role groups. */
const ROLE_ORDER: SmartDiffRole[] = ["core", "tests", "wiring", "docs", "boilerplate"];

const SEV_RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1, INFO: 0 };
const SEV_ORDER: Severity[] = ["CRITICAL", "WARNING", "SUGGESTION", "INFO"];

function highestSeverityColor(findings: FindingRecord[]): string {
  let top: Severity = "INFO";
  for (const f of findings) {
    const sev = f.severity as Severity;
    if (SEV_RANK[sev] > SEV_RANK[top]) top = sev;
  }
  return SEV[top].c;
}

/** Returns [{severity, count, color}] in descending severity order, omitting zeros. */
function severityCounts(findings: FindingRecord[]) {
  const counts = new Map<Severity, number>();
  for (const f of findings) {
    const sev = f.severity as Severity;
    counts.set(sev, (counts.get(sev) ?? 0) + 1);
  }
  return SEV_ORDER
    .filter((s) => (counts.get(s) ?? 0) > 0)
    .map((s) => ({ severity: s, count: counts.get(s)!, color: SEV[s].c }));
}

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
}

/**
 * Build a Map<"RIGHT:<line>", FindingRecord[]> for a given file path,
 * using the finding_lines from the smart-diff group and the full FindingRecord
 * list from the latest review.
 */
function buildFindingsByLine(
  filePath: string,
  findingLines: number[],
  allFindings: FindingRecord[],
): Map<string, FindingRecord[]> {
  const lineSet = new Set(findingLines);
  const result = new Map<string, FindingRecord[]>();

  for (const finding of allFindings) {
    if (finding.file !== filePath) continue;
    if (!lineSet.has(finding.start_line)) continue;
    const key = `RIGHT:${finding.start_line}`;
    const existing = result.get(key);
    if (existing) {
      existing.push(finding);
    } else {
      result.set(key, [finding]);
    }
  }

  return result;
}

export function DiffTab({ prId, filesCount, files, canComment }: DiffTabProps) {
  const t = useTranslations("prReview");
  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const { data: smartDiff } = usePrSmartDiff(prId);
  const { data: reviews } = usePrReviews(prId);

  // Comments start hidden so the diff is clean by default — toggle to reveal.
  const [showComments, setShowComments] = React.useState(false);
  // Smart Diff grouping — enabled by default when data is available.
  const [grouped, setGrouped] = React.useState(true);
  // Per-role collapse counters — increment to collapse all cards in a group.
  const [collapseKeys, setCollapseKeys] = React.useState<Partial<Record<SmartDiffRole, number>>>({});
  const collapseGroup = (role: SmartDiffRole) =>
    setCollapseKeys((prev) => ({ ...prev, [role]: (prev[role] ?? 0) + 1 }));

  const commentCount = comments?.length ?? 0;

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setShowComments(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : "Couldn't post the comment to GitHub.");
        throw err;
      }
    },
  };

  // Flatten all findings across all reviews for cross-referencing.
  const allFindings: FindingRecord[] = React.useMemo(
    () => (reviews ?? []).flatMap((r) => r.findings),
    [reviews],
  );

  // Build a quick lookup: file path → PrFile
  const fileByPath = React.useMemo(() => {
    const map = new Map<string, PrFile>();
    for (const f of files) map.set(f.path, f);
    return map;
  }, [files]);

  const showGrouped = grouped && !!smartDiff;

  const roleLabelKey: Record<SmartDiffRole, string> = {
    core: "coreLabel",
    tests: "testsLabel",
    wiring: "wiringLabel",
    docs: "docsLabel",
    boilerplate: "boilerplateLabel",
  };

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {smartDiff && (
              <Button
                kind="ghost"
                size="sm"
                icon={grouped ? "Layers" : "ListChecks"}
                onClick={() => setGrouped((v) => !v)}
              >
                {grouped ? t("smartDiff.groupedByRole") : "Original order"}
              </Button>
            )}
            {commentCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showComments ? "EyeOff" : "Eye"}
                onClick={() => setShowComments((v) => !v)}
              >
                {showComments ? "Hide comments" : "Show comments"} ({commentCount})
              </Button>
            )}
          </div>
        }
      >
        Files changed · {filesCount} files
      </SectionLabel>

      {showGrouped ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {ROLE_ORDER.flatMap((role) => {
            const group = smartDiff.groups.find((g) => g.role === role);
            if (!group || group.files.length === 0) return [];

            const filesWithFindings = group.files.filter((f) => f.finding_lines.length > 0).length;
            const totalFindings = group.files.reduce((sum, f) => sum + f.finding_lines.length, 0);
            const roleLabel = t(`smartDiff.${roleLabelKey[role]}` as Parameters<typeof t>[0]);
            const groupFindings = allFindings.filter((f) => group.files.some((gf) => gf.path === f.file));
            const groupSevCounts = severityCounts(groupFindings);

            return [
              <div key={role}>
                {/* Group header */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "8px 0 6px",
                    marginBottom: 6,
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      color: "var(--text-muted)",
                    }}
                  >
                    {roleLabel}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      color: "var(--text-muted)",
                      background: "var(--bg-hover)",
                      borderRadius: 4,
                      padding: "1px 6px",
                    }}
                  >
                    {t("smartDiff.filesCount", { count: group.files.length })}
                  </span>
                  {groupSevCounts.map(({ severity, count, color }) => (
                    <span
                      key={severity}
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color }}
                    >
                      <span
                        style={{ width: 6, height: 6, borderRadius: "50%", background: color, display: "inline-block" }}
                        aria-hidden="true"
                      />
                      {count}
                    </span>
                  ))}
                  <Button
                    kind="ghost"
                    size="sm"
                    icon="ChevronsUpDown"
                    onClick={() => collapseGroup(role)}
                    title="Collapse all files"
                  />
                </div>

                {/* Files in the group */}
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {group.files.map((smartFile) => {
                    const rawFile = fileByPath.get(smartFile.path);
                    if (!rawFile) return null;

                    const findingsByLine =
                      smartFile.finding_lines.length > 0
                        ? buildFindingsByLine(smartFile.path, smartFile.finding_lines, allFindings)
                        : undefined;
                    const fileFindings = allFindings.filter((f) => f.file === smartFile.path);
                    const fileDotColor = fileFindings.length > 0 ? highestSeverityColor(fileFindings) : "var(--accent)";

                    return (
                      <FileCard
                        key={smartFile.path}
                        file={rawFile}
                        commenting={commenting}
                        findingDot={smartFile.finding_lines.length > 0}
                        findingCount={smartFile.finding_lines.length}
                        findingColor={fileDotColor}
                        findingsByLine={findingsByLine}
                        forceCollapsed={role === "docs" || role === "boilerplate"}
                        collapseKey={collapseKeys[role]}
                        prId={prId ?? undefined}
                      />
                    );
                  })}
                </div>
              </div>,
            ];
          })}
        </div>
      ) : (
        <DiffViewer files={files} commenting={commenting} />
      )}
    </section>
  );
}
