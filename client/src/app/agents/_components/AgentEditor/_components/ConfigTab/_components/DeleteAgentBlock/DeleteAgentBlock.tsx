"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useDeleteAgent } from "@/lib/hooks/agents";
import { s } from "./styles";

/** «Delete agent» block at the bottom of Config. Asks for confirmation, then lands on /agents. */
export function DeleteAgentBlock({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const del = useDeleteAgent();

  const remove = async () => {
    if (!window.confirm(t("delete.confirm", { name: agent.name }))) return;
    try {
      // Awaited rather than a per-call callback: this block may unmount as the agent leaves the cache.
      await del.mutateAsync(agent.id);
    } catch {
      return; // the global mutation error toast reports it
    }
    router.replace("/agents");
  };

  return (
    <div style={s.block}>
      <div style={s.text}>
        <div style={s.title}>{t("delete.title")}</div>
        <div style={s.body}>{t("delete.body")}</div>
      </div>
      <Button kind="danger" size="sm" icon="Trash" onClick={() => void remove()} loading={del.isPending}>
        {t("delete.button")}
      </Button>
    </div>
  );
}
