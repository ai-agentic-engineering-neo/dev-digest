/* hooks/multi-agent.ts — Multi-Agent Review: start a group run, read its
   results, estimates, and per-run live status streams. */
"use client";

import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, API_BASE } from "../api";
import type {
  AgentEstimates,
  MultiAgentRun,
  MultiAgentRunList,
  ReviewRunResponse,
  RunEvent,
} from "@devdigest/shared";

export const multiAgentRunKey = (id: string | null | undefined) => ["multi-agent-run", id] as const;

/** One multi-agent run. Polls while it is running so a missed event self-heals. */
export function useMultiAgentRun(id: string | null | undefined) {
  return useQuery({
    queryKey: multiAgentRunKey(id),
    queryFn: () => api.get<MultiAgentRun>(`/multi-agent-runs/${id}`),
    enabled: !!id,
    refetchInterval: (query) => (query.state.data?.status === "running" ? 4000 : false),
  });
}

/** Earlier multi-agent runs of a PR, newest first. */
export function usePrMultiAgentRuns(prId: string | null | undefined) {
  return useQuery({
    queryKey: ["pr-multi-agent-runs", prId],
    queryFn: () => api.get<MultiAgentRunList>(`/pulls/${prId}/multi-agent-runs`),
    enabled: !!prId,
  });
}

/** Median duration / cost of each enabled agent's last done runs. */
export function useAgentEstimates() {
  return useQuery({
    queryKey: ["multi-agent-estimates"],
    queryFn: () => api.get<AgentEstimates>("/multi-agent/estimates"),
  });
}

/** Start one review for exactly these agents; the response carries the group id. */
export function useStartMultiAgentReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ prId, agentIds }: { prId: string; agentIds: string[] }) =>
      api.post<ReviewRunResponse>(`/pulls/${prId}/review`, { agentIds }),
    onSuccess: (_d, { prId }) => {
      qc.invalidateQueries({ queryKey: ["reviews", prId] });
      qc.invalidateQueries({ queryKey: ["pr-runs", prId] });
      qc.invalidateQueries({ queryKey: ["pr-multi-agent-runs", prId] });
    },
  });
}

export interface RunStreamState {
  /** Message of the newest event, null until one arrives. */
  lastLine: string | null;
  /** True once the stream closed (run ended or connection lost). */
  ended: boolean;
}

/**
 * One SSE stream per run. Exposes the newest log line of each run and calls
 * `onEnded(runId)` when a stream closes — for a dropped connection too, so the
 * caller re-reads the run's status from the API.
 */
export function useRunStreams(
  runIds: string[],
  onEnded: (runId: string) => void,
): Record<string, RunStreamState> {
  const [state, setState] = React.useState<Record<string, RunStreamState>>({});
  const onEndedRef = React.useRef(onEnded);
  onEndedRef.current = onEnded;
  const key = runIds.join(",");

  React.useEffect(() => {
    const ids = key ? key.split(",") : [];
    const sources = ids.map((runId) => {
      const es = new EventSource(`${API_BASE}/runs/${runId}/events`);
      const onMsg = (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(ev.data) as RunEvent;
          setState((prev) => ({ ...prev, [runId]: { lastLine: parsed.msg, ended: false } }));
        } catch {
          /* keepalive frames carry no JSON */
        }
      };
      es.onmessage = onMsg;
      for (const kind of ["info", "tool", "result", "error"]) {
        es.addEventListener(kind, onMsg as EventListener);
      }
      es.onerror = () => {
        es.close();
        setState((prev) => ({
          ...prev,
          [runId]: { lastLine: prev[runId]?.lastLine ?? null, ended: true },
        }));
        onEndedRef.current(runId);
      };
      return es;
    });
    return () => {
      for (const es of sources) es.close();
    };
  }, [key]);

  return state;
}
