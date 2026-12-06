/* ReviewFocus — the brief's reading order: `file:line — reason` rows; a click
   opens the file at that line in Files changed. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { PrBrief } from "@devdigest/shared";
import { contentKeys, openLabel } from "../../helpers";
import { s } from "./styles";

interface ReviewFocusProps {
  items: PrBrief["review_focus"];
  onOpenFile: (file: string, line: number | null) => void;
}

export function ReviewFocus({ items, onOpenFile }: ReviewFocusProps) {
  const t = useTranslations("brief");
  const keys = contentKeys(items.map((f) => `${f.file}:${f.line}:${f.reason}`));
  return (
    <div style={s.block}>
      <div style={s.head}>
        <span style={s.icon}>
          <Icon.ListChecks size={14} />
        </span>
        <h3 style={s.heading}>{t("card.focus")}</h3>
        {items.length > 0 && (
          <Badge color="var(--accent-text)" bg="var(--accent-bg)">
            {items.length}
          </Badge>
        )}
      </div>
      {items.length === 0 ? (
        <span style={s.muted}>{t("card.noFocus")}</span>
      ) : (
        <ol style={s.list}>
          {items.map((item, i) => {
            const { key, values } = openLabel(item.file, item.line);
            return (
              <li key={keys[i]}>
                <button
                  type="button"
                  style={s.row}
                  aria-label={t(key, values)}
                  onClick={() => onOpenFile(item.file, item.line)}
                >
                  <span style={s.marker}>▸</span>
                  <span className="mono" style={s.ref}>{`${item.file}:${item.line}`}</span>
                  <span style={s.reason}>
                    <span aria-hidden="true">— </span>
                    {item.reason}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
