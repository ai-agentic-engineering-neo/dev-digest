"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { useAgents, useUpdateAgent } from "@/lib/hooks/agents";
import { AgentPane } from "../AgentPane";
import { AgentsEmpty } from "../AgentsEmpty";
import { AgentsList } from "../AgentsList";
import { CreateAgentModal } from "../CreateAgentModal";
import { PaneSkeleton } from "../PaneSkeleton";
import { pickAgentId, toTabKey } from "./helpers";
import { s } from "./styles";

/**
 * Master-detail shell of `/agents` and `/agents/:id`. Both the list and the editor pane live here, so
 * the editor (and its unsaved edits) stays mounted when a tab link moves from `/agents`, which shows
 * the first agent, to `/agents/:id`.
 */
export function AgentsLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const { id } = useParams<{ id?: string }>();
  const search = useSearchParams();
  const tab = toTabKey(search.get("tab"));
  const { data: agents, isLoading, isError, refetch } = useAgents();
  const update = useUpdateAgent();
  const [creating, setCreating] = React.useState(false);
  const create = () => setCreating(true);

  // The agent `/agents` shows is held, so a refetch that reorders the list cannot swap the editor.
  const [held, setHeld] = React.useState<string>();
  const picked = pickAgentId(agents, held);
  if (picked !== held) setHeld(picked);
  const shownId = id ?? picked;
  const active = agents?.find((a) => a.id === id);
  const crumb = [
    { label: t("list.breadcrumbLab") },
    { label: t("list.breadcrumb"), href: "/agents" },
    ...(id ? [{ label: active?.name ?? t("editor.agentFallback") }] : []),
  ];

  const setTab = (next: string) => {
    if (!shownId) return;
    const params = new URLSearchParams(search.toString());
    params.set("tab", next);
    router.replace(`/agents/${shownId}?${params.toString()}`);
  };

  let pane: React.ReactNode = null;
  if (shownId) pane = <AgentPane agentId={shownId} tab={tab} onTab={setTab} />;
  else if (isLoading) pane = <PaneSkeleton />;
  else if (agents) pane = <AgentsEmpty onCreate={create} />;

  return (
    <AppShell crumb={crumb}>
      {creating && <CreateAgentModal onClose={() => setCreating(false)} />}
      <div style={s.split}>
        <div style={s.left}>
          <AgentsList
            agents={agents ?? []}
            isLoading={isLoading}
            isError={isError && !agents}
            activeId={shownId}
            onRetry={() => void refetch()}
            onSelect={(agentId) => router.push(`/agents/${agentId}?tab=${tab}`)}
            onToggle={(agentId, enabled) => update.mutate({ id: agentId, patch: { enabled } })}
            onCreate={create}
          />
        </div>
        <div style={s.right}>{pane}</div>
      </div>
      {children}
    </AppShell>
  );
}
