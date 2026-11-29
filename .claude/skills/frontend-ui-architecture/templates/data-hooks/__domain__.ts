/* hooks/__domain__.ts: TanStack Query hooks for the __domain__ API domain.
   The ONLY place components get __domain__ data from (FUA-D1). */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { __Entity__ } from "@devdigest/shared";

// ---- Query-key factory (FUA-D2): every key for this domain comes from here ----
export const __domain__Keys = {
  all: ["__domain__"] as const,
  byPr: (repoId: string, prNumber: number) => ["__domain__", repoId, prNumber] as const,
  detail: (id: string) => ["__domain__", "detail", id] as const,
};

// ---- Queries ----
export function use__Entity__(repoId: string, prNumber: number) {
  return useQuery({
    queryKey: __domain__Keys.byPr(repoId, prNumber),
    queryFn: () => api.get<{ items: __Entity__[] }>(`__endpoint__`),
  });
}

// ---- Mutations: invalidation lives HERE, never in pages/components (FUA-D3) ----
export function useDelete__Entity__(repoId: string, prNumber: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/__domain__/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: __domain__Keys.byPr(repoId, prNumber) }),
  });
}
