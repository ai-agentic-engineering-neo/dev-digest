/* BodyEditor — markdown editor frame for a skill body (skill Config tab and
   the Conventions "Create skill" modal): file-name header with
   an "unsaved" marker and a live (approximate) token count, then a mono
   textarea with a line-number gutter whose scroll follows the textarea.
   No syntax highlighting and no editor dependency on purpose. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import { approxTokens } from "@/lib/skills";
import { s } from "./styles";

export function BodyEditor({
  fileName,
  value,
  onChange,
  dirty,
  placeholder,
  height,
}: {
  fileName: string;
  value: string;
  onChange: (v: string) => void;
  dirty?: boolean;
  placeholder?: string;
  /** Editor height in px (default 420). */
  height?: number;
}) {
  const t = useTranslations("skills");
  const gutterRef = React.useRef<HTMLDivElement>(null);
  const lineCount = Math.max(1, value.split("\n").length);

  return (
    <div style={s.frame}>
      <div style={s.header}>
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={s.fileName}>
          {fileName}
        </span>
        {dirty && <Badge color="var(--text-muted)">{t("config.unsaved")}</Badge>}
        <span style={s.tokens} title={t("config.tokensTitle")}>
          {t("config.tokens", { count: approxTokens(value) })}
        </span>
      </div>
      <div style={height ? { ...s.body, height } : s.body}>
        <div ref={gutterRef} className="mono" style={s.gutter} aria-hidden="true">
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <textarea
          className="mono"
          aria-label={t("config.body")}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => {
            if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
          }}
          style={s.textarea}
        />
      </div>
    </div>
  );
}
