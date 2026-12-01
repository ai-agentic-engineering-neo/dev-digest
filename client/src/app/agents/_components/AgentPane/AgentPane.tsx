"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Icon } from "@devdigest/ui";
import { useAgent } from "@/lib/hooks/agents";
import { ApiError } from "@/lib/api";
import { AgentEditor } from "../AgentEditor";
import { PaneSkeleton } from "../PaneSkeleton";
import { s } from "./styles";

/** The editor side of the agents screen: header (icon + name) and the tabbed editor of one agent. */
export function AgentPane({ agentId, tab, onTab }: { agentId: string; tab: string; onTab: (t: string) => void }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const { data: agent, isLoading, error, refetch } = useAgent(agentId);

  if (isLoading) return <PaneSkeleton />;
  // Only without data: a failed background refetch must not unmount the editor and its unsaved edits.
  if (!agent) {
    return (
      <ErrorState
        fullScreen
        title={t("editor.loadErrorTitle")}
        body={error instanceof ApiError ? error.message : t("editor.loadErrorBody")}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <>
      <div style={s.header}>
        <Icon.Cpu size={18} style={s.icon} />
        <h1 style={s.h1}>{agent.name}</h1>
        <div style={s.actions}>
          <Button kind="secondary" size="sm" icon="GitPullRequest" onClick={() => router.push("/")}>
            {t("editor.runOnPr")}
          </Button>
        </div>
      </div>
      {/* Keyed by agent: unsaved edits never carry over to another one. */}
      <AgentEditor key={agent.id} agent={agent} tab={tab} onTab={onTab} />
    </>
  );
}
