"use client";

import React from "react";
import { useParams } from "next/navigation";
import { AgentEvalDetail } from "./_components/AgentEvalDetail";

/* Route: /eval/agents/:id. Thin entry — range/cursor live in the URL, owned by AgentEvalDetail. */
export default function AgentEvalPage() {
  const { id } = useParams<{ id: string }>();
  return <AgentEvalDetail agentId={id} />;
}
