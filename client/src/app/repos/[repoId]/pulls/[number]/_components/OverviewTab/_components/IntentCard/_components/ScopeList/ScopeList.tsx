"use client";

import React from "react";
import { Icon, type IconName } from "@devdigest/ui";
import { s } from "./styles";

interface ScopeListProps {
  title: string;
  items: string[];
  /** Shown (muted) when `items` is empty. */
  emptyLabel: string;
  icon: IconName;
  /** CSS colour of the bullet icon. */
  color: string;
}

/** One intent scope column: IN SCOPE or OUT OF SCOPE. */
export function ScopeList({ title, items, emptyLabel, icon, color }: ScopeListProps) {
  const I = Icon[icon];
  return (
    <div>
      <div style={s.heading}>{title}</div>
      {items.length === 0 ? (
        <div style={s.empty}>{emptyLabel}</div>
      ) : (
        <ul aria-label={title} style={s.list}>
          {items.map((item, i) => (
            // Items are model-written phrases; duplicates are possible, so the index disambiguates.
            <li key={`${i}-${item}`} style={s.item}>
              <I size={14} style={s.icon(color)} />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
