/* Review focus: ordered `ref — reason` list. Untrusted text → text nodes only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { BriefFocusItem } from "@devdigest/shared";
import { BriefRef } from "../BriefRef";

export interface ReviewFocusProps {
  items: readonly BriefFocusItem[];
  repoFullName: string;
  onNavigateRef: (href: string) => void;
}

export function ReviewFocus({ items, repoFullName, onNavigateRef }: ReviewFocusProps) {
  const t = useTranslations("prReview.overview.brief");
  return (
    <section>
      <h3 style={{ margin: "0 0 6px", display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase" }}>
        {t("reviewFocus")}
        <Badge>{items.length}</Badge>
      </h3>
      <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6, fontSize: 13.5 }}>
        {items.map((item, i) => (
          <li key={`${item.ref.path}:${item.ref.start_line}:${i}`}>
            <BriefRef fileRef={item.ref} repoFullName={repoFullName} onNavigateRef={onNavigateRef} />
            {item.reason != null && <span style={{ color: "var(--text-secondary)" }}> — {item.reason}</span>}
            {(item.basis === "finding" || item.basis === "core_change") && (
              <span style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: 8 }}>{t(`basis.${item.basis}`)}</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
