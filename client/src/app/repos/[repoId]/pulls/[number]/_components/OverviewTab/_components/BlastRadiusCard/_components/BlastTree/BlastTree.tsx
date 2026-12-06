/* BlastTree — the changed symbols as collapsible groups: callers as GitHub links with the function
   name beside file:line, then the endpoints and cron jobs that depend on the symbol. */
"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { BlastRadius, DownstreamImpact } from "@devdigest/shared";
import { callerHref } from "../../helpers";
import { s } from "./styles";

interface BlastTreeProps {
  blast: BlastRadius;
  repoFullName: string | null;
  /** The sha the caller links point at. */
  sha: string;
}

export function BlastTree({ blast, repoFullName, sha }: BlastTreeProps) {
  const t = useTranslations("blast");
  // Only the first symbol starts open: it has the highest rank.
  const [open, setOpen] = useState<Set<string>>(() => new Set(blast.downstream.slice(0, 1).map((g) => g.symbol)));
  const toggle = (symbol: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(symbol)) next.add(symbol);
      return next;
    });

  if (blast.downstream.length === 0) {
    const symbols = blast.changed_symbols.length;
    return <span style={s.note}>{symbols === 0 ? t("noSymbols") : t("noDownstream", { count: symbols })}</span>;
  }
  return (
    <div style={s.groups}>
      {blast.downstream.map((group) => (
        <SymbolGroup
          key={group.symbol}
          group={group}
          open={open.has(group.symbol)}
          onToggle={() => toggle(group.symbol)}
          repoFullName={repoFullName}
          sha={sha}
        />
      ))}
    </div>
  );
}

function SymbolGroup({
  group,
  open,
  onToggle,
  repoFullName,
  sha,
}: {
  group: DownstreamImpact;
  open: boolean;
  onToggle: () => void;
  repoFullName: string | null;
  sha: string;
}) {
  const t = useTranslations("blast");
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;
  return (
    <div style={s.group}>
      <h4 style={s.symbol}>
        <button type="button" aria-expanded={open} onClick={onToggle} style={s.symbolToggle}>
          <Chevron size={14} aria-hidden="true" />
          <span>{group.symbol}</span>
          <span style={s.callerCount}>{t("callerCount", { count: group.callers.length })}</span>
        </button>
      </h4>
      {open && (
        <>
          <ul style={s.callers}>
            {group.callers.map((caller) => {
              const label = t("callerLink", { file: caller.file, line: caller.line });
              const href = callerHref(repoFullName, sha, caller);
              return (
                <li key={`${caller.file}:${caller.line}`} style={s.caller}>
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" style={s.callerLink}>
                      {label}
                    </a>
                  ) : (
                    <span>{label}</span>
                  )}
                  <span style={s.callerName}>{caller.name}</span>
                </li>
              );
            })}
          </ul>
          <ChipGroup
            label={t("endpoints")}
            items={group.endpoints_affected}
            color="var(--accent-text)"
            bg="var(--accent-bg)"
          />
          <ChipGroup label={t("crons")} items={group.crons_affected} color="var(--warn)" bg="var(--warn-bg)" />
        </>
      )}
    </div>
  );
}

/** A labelled row of chips (endpoints or cron jobs); nothing when the list is empty. */
function ChipGroup({ label, items, color, bg }: { label: string; items: string[]; color: string; bg: string }) {
  if (items.length === 0) return null;
  return (
    <div role="group" aria-label={label} style={s.chipGroup}>
      <span style={s.chipCaption}>{label}</span>
      <div style={s.chips}>
        {items.map((item) => (
          <Badge key={item} color={color} bg={bg}>
            {item}
          </Badge>
        ))}
      </div>
    </div>
  );
}
