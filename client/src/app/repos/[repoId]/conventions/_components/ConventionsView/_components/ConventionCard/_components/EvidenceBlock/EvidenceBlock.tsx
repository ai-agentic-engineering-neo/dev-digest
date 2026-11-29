/* EvidenceBlock — where a convention was found: `path:start-end` (a GitHub link pinned to the
   scanned commit when the server has one) and the verified code fragment. */
"use client";

import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { evidenceLabel } from "./helpers";
import { s } from "./styles";

export function EvidenceBlock({
  path,
  startLine,
  endLine,
  url,
  snippet,
}: {
  path: string;
  startLine: number | null;
  endLine: number | null;
  url: string | null;
  snippet: string;
}) {
  const t = useTranslations("conventions");
  const label = evidenceLabel(path, startLine, endLine);
  return (
    <div style={s.root} data-testid="convention-evidence">
      <div style={s.head}>
        <Icon.FileText size={13} style={s.icon} aria-hidden />
        {url ? (
          <a
            className="mono"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            title={t("card.openOnGitHub")}
            style={s.link}
          >
            {label}
            <Icon.ExternalLink size={12} aria-hidden />
          </a>
        ) : (
          <span className="mono" style={s.path}>
            {label}
          </span>
        )}
      </div>
      <pre style={s.pre}>
        <code className="mono">{snippet}</code>
      </pre>
    </div>
  );
}
