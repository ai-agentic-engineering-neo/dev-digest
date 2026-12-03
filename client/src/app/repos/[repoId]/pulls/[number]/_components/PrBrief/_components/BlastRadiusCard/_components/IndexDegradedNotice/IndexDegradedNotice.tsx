"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button } from "@devdigest/ui";
import type { BlastDegradedReason } from "@devdigest/shared";
import { useResyncBlast, type ResyncState } from "@/lib/hooks/blast";
import { RESYNCABLE } from "./constants";

interface IndexDegradedNoticeProps {
  reason: BlastDegradedReason;
  repoId: string;
  prId: string;
}

const STATE_TEXT: Partial<Record<ResyncState, "resyncDone" | "resyncFailed" | "resyncTimeout">> = {
  done: "resyncDone",
  failed: "resyncFailed",
  timeout: "resyncTimeout",
};

/** "Index incomplete" badge with the reason and, when it can help, a Resync button. */
export function IndexDegradedNotice({ reason, repoId, prId }: IndexDegradedNoticeProps) {
  const t = useTranslations("blast.degraded");
  const { resync, state } = useResyncBlast(repoId, prId);
  const running = state === "running";
  const stateKey = STATE_TEXT[state];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge icon="AlertTriangle" color="var(--warn)" bg="var(--warn-bg)">
        {t("badge")}
      </Badge>
      <span className="text-xs text-text-muted">{t(`reason.${reason}`)}</span>
      {RESYNCABLE.has(reason) && (
        <Button size="sm" icon="RefreshCw" disabled={running} onClick={resync}>
          {running ? t("resyncing") : t("resync")}
        </Button>
      )}
      {stateKey && <span className="text-xs text-text-muted">{t(stateKey)}</span>}
    </div>
  );
}
