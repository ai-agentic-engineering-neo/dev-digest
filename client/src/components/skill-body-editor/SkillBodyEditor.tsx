"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import { highlightMarkdown } from "./highlight";
import { s } from "./styles";

/**
 * Markdown editor: a transparent textarea over a highlighted copy of the text. The copy defines the
 * height (one row per source line, wrapping like the textarea, so line numbers stay on their line)
 * and a single outer container scrolls both layers, so there is no scroll state to synchronise.
 */
export function SkillBodyEditor({
  name,
  value,
  onChange,
  unsaved,
  tokens,
  maxLength,
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  unsaved?: boolean;
  tokens?: number;
  maxLength: number;
}) {
  const t = useTranslations("skills");
  const lines = highlightMarkdown(value);
  const tooLong = value.length > maxLength;
  const errorId = React.useId();
  return (
    <div>
      <div style={s.box(tooLong)}>
        <div style={s.head}>
          <Icon.FileText size={14} style={s.headIcon} />
          <span className="mono" style={s.filename}>
            {name.trim() || t("editor.untitled")}.md
          </span>
          {unsaved && <Badge color="var(--text-muted)">{t("editor.unsaved")}</Badge>}
          <span className="mono tnum" style={s.tokens}>
            {tokens === undefined ? t("editor.tokensPending") : t("editor.tokens", { count: tokens })}
          </span>
        </div>
        <div style={s.scroll}>
          <div style={s.layers}>
            <div aria-hidden="true" className="mono" style={s.highlight}>
              {lines.map((segments, i) => (
                <div key={i} style={s.row(segments[0]?.kind === "marker")}>
                  <span className="tnum" style={s.lineNo}>
                    {i + 1}
                  </span>
                  {value === "" ? (
                    <span style={s.placeholder}>{t("editor.placeholder")}</span>
                  ) : segments.length === 0 ? (
                    "​"
                  ) : (
                    segments.map((seg, j) => (
                      <span key={j} data-kind={seg.kind} style={s.segment[seg.kind]}>
                        {seg.text}
                      </span>
                    ))
                  )}
                </div>
              ))}
            </div>
            <textarea
              className="mono"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              // The outer container scrolls; the textarea itself must never drift from the copy.
              onScroll={(e) => {
                e.currentTarget.scrollTop = 0;
                e.currentTarget.scrollLeft = 0;
              }}
              aria-label={t("config.body")}
              aria-invalid={tooLong || undefined}
              aria-describedby={tooLong ? errorId : undefined}
              spellCheck={false}
              style={s.textarea}
            />
          </div>
        </div>
      </div>
      {tooLong && (
        <div id={errorId} role="alert" style={s.error}>
          {t("editor.tooLong", { max: maxLength, count: value.length })}
        </div>
      )}
    </div>
  );
}
