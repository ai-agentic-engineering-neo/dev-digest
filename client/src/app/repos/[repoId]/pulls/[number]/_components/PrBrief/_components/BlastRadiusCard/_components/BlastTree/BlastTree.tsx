"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, MonoLink } from "@devdigest/ui";
import type { BlastCallerHop, BlastDownstream, ChangedSymbol } from "@devdigest/shared";
import { DEFAULT_OPEN } from "../../constants";
import { callerLocation, isCapped, nestCallers, symbolsWithoutCallers } from "../../helpers";

interface BlastTreeProps {
  downstream: BlastDownstream[];
  changedSymbols: ChangedSymbol[];
  maxCallers: number;
  linkFor: (file: string, line: number) => string | null;
}

/** Collapsible tree: one row per changed symbol (server rank order), callers beneath it. */
export function BlastTree({ downstream, changedSymbols, maxCallers, linkFor }: BlastTreeProps) {
  const t = useTranslations("blast");
  const [open, setOpen] = React.useState<Set<string>>(
    () => new Set(downstream.slice(0, DEFAULT_OPEN).map((d) => d.symbol)),
  );
  const toggle = (symbol: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(symbol)) next.delete(symbol);
      else next.add(symbol);
      return next;
    });

  const renderCaller = (c: BlastCallerHop, indirect: boolean) => {
    const location = callerLocation(c.file, c.line);
    const href = linkFor(c.file, c.line);
    return (
      <li key={`${c.file}|${c.name}|${c.line}|${c.depth}`} className={`flex items-center gap-1.5 py-0.5 ${indirect ? "pl-5" : ""}`}>
        <Icon.CornerDownRight size={13} className="text-text-muted" />
        {href ? (
          <span aria-label={t("openOnGitHub", { location })}>
            <MonoLink href={href}>{location}</MonoLink>
          </span>
        ) : (
          <span className="font-mono text-[13px] text-text-secondary">{location}</span>
        )}
        <span className="ml-auto text-[11px] text-text-muted">
          {indirect ? t("viaCaller", { name: c.via }) : c.name}
        </span>
      </li>
    );
  };

  const uncovered = symbolsWithoutCallers(changedSymbols, downstream);

  return (
    <div className="flex flex-col gap-0.5">
      {downstream.map((group) => {
        const isOpen = open.has(group.symbol);
        const nested = nestCallers(group.callers);
        const indirect = group.callers.filter((c) => c.depth > 1).length;
        return (
          <div key={group.symbol}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => toggle(group.symbol)}
              className={`flex items-center gap-1.5 w-full px-1.5 py-[5px] rounded-md text-left ${isOpen ? "bg-bg-hover" : ""}`}
            >
              <Icon.ChevronRight
                size={13}
                className={`text-text-muted transition-transform ${isOpen ? "rotate-90" : ""}`}
              />
              <Icon.Code size={13} className="text-accent" />
              <span className="font-mono text-[12.5px] font-semibold">{group.symbol}()</span>
              <span className="ml-auto text-[11px] text-text-muted">
                {t("callerCount", { count: group.callers.length })}
                {indirect > 0 && ` · ${t("indirectCount", { count: indirect })}`}
              </span>
            </button>
            {isOpen && (
              <div className="pl-3.5 pt-1 pb-2">
                <ul className="m-0 list-none border-l border-border-strong ml-2.5 pl-2">
                  {nested.map(({ caller, children }) => (
                    <React.Fragment key={`${caller.file}|${caller.name}|${caller.line}|${caller.depth}`}>
                      {renderCaller(caller, caller.depth > 1)}
                      {children.map((child) => renderCaller(child, true))}
                    </React.Fragment>
                  ))}
                </ul>
                {isCapped(group, maxCallers) && (
                  <div className="text-[11px] text-text-muted pt-1">{t("callersCapped", { max: maxCallers })}</div>
                )}
                {group.endpoints_affected.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2 pl-[18px]" aria-label={t("endpoints")}>
                    {group.endpoints_affected.map((e) => (
                      <Badge key={e} mono icon="Globe" color="var(--accent-text)" bg="var(--accent-bg)">
                        {e}
                      </Badge>
                    ))}
                  </div>
                )}
                {group.crons_affected.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1.5 pl-[18px]" aria-label={t("crons")}>
                    {group.crons_affected.map((c) => (
                      <Badge key={c} mono icon="Clock" color="var(--warn)" bg="var(--warn-bg)">
                        {c}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {uncovered > 0 && (
        <div className="text-[11px] text-text-muted pt-1">{t("symbolsWithoutCallers", { count: uncovered })}</div>
      )}
    </div>
  );
}
