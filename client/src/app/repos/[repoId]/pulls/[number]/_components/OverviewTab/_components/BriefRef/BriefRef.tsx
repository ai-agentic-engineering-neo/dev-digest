/* One brief file reference: an in-diff button, a new-tab GitHub link, or plain
   text. All text is untrusted → React text nodes only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BriefFileRef } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { briefDiffHref, formatRef } from "../../helpers";

export interface BriefRefProps {
  fileRef: BriefFileRef;
  repoFullName: string | null;
  onNavigateRef: (href: string) => void;
}

const text: React.CSSProperties = {
  fontFamily: "var(--font-mono, monospace)",
  fontSize: 12,
  maxWidth: "100%",
  overflowWrap: "anywhere",
  textAlign: "left",
};
const control: React.CSSProperties = {
  ...text,
  background: "none",
  border: "none",
  padding: 0,
  color: "var(--accent-text)",
  cursor: "pointer",
  textDecoration: "underline",
};
const label: React.CSSProperties = { fontSize: 11, color: "var(--text-muted)", marginLeft: 6 };

export function BriefRef({ fileRef, repoFullName, onNavigateRef }: BriefRefProps) {
  const t = useTranslations("prReview.overview.brief");
  const display = formatRef(fileRef);

  if (fileRef.location === "diff") {
    return (
      <button type="button" style={control} title={display} onClick={() => onNavigateRef(briefDiffHref(fileRef))}>
        {display}
      </button>
    );
  }

  const outside = <span style={label}>{t("outsideDiff")}</span>;
  if (!fileRef.sha || !repoFullName) {
    return (
      <span>
        <span style={text} title={display}>
          {display}
        </span>
        {outside}
      </span>
    );
  }
  return (
    <span>
      <a
        style={control}
        title={display}
        href={githubBlobUrl(repoFullName, fileRef.sha, fileRef.path, fileRef.start_line ?? undefined)}
        target="_blank"
        rel="noopener noreferrer"
      >
        {display}
      </a>
      {outside}
    </span>
  );
}
