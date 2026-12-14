/* /multi-agent/runs/:id — results of one multi-agent review. Thin route entry. */
"use client";

import { use } from "react";
import { MultiAgentResults } from "./_components/MultiAgentResults";

export default function MultiAgentRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <MultiAgentResults id={id} />;
}
