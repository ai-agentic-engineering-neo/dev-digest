import type { FindingRecord, PrFile, Severity, SmartDiff, SmartDiffRole } from "@devdigest/shared";
import { highestSeverity } from "@/components/diff-viewer";
import { SMART_DIFF_ROLE_ORDER } from "@/lib/smart-diff";
import { COLLAPSED_ROLES } from "./constants";

/** One Smart Diff group ready to render (server grouping joined with the PR's files and findings). */
export interface RenderGroup {
  role: SmartDiffRole;
  files: PrFile[];
  filesWithFindings: number;
  severity: Severity | null;
  defaultOpen: boolean;
}

/**
 * Join the server's grouping with the PR's files and findings: always five groups
 * in role order; files the response doesn't list fall into `core`.
 */
export function buildRenderGroups(smart: SmartDiff, files: PrFile[], findings: FindingRecord[]): RenderGroup[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const listed = new Set<string>();
  const groups = SMART_DIFF_ROLE_ORDER.map((role) => {
    const sg = smart.groups.find((g) => g.role === role)?.files ?? [];
    const present = sg.filter((sf) => byPath.has(sf.path));
    for (const sf of present) listed.add(sf.path);
    return {
      role,
      files: present.map((sf) => byPath.get(sf.path)!),
      filesWithFindings: present.filter((sf) => sf.finding_lines.length > 0).length,
    };
  });
  const unlisted = files.filter((f) => !listed.has(f.path));
  return groups.map((g) => {
    const groupFiles = g.role === "core" ? [...g.files, ...unlisted] : g.files;
    const paths = new Set(groupFiles.map((f) => f.path));
    return {
      role: g.role,
      files: groupFiles,
      filesWithFindings: g.filesWithFindings,
      severity: highestSeverity(findings.filter((f) => paths.has(f.file))),
      defaultOpen: !COLLAPSED_ROLES.has(g.role),
    };
  });
}
