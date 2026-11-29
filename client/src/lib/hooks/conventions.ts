/* hooks/conventions.ts — React Query hooks for the Conventions Extractor UI
   (spec: client/specs/2026-11-28-conventions-ui.md). Query key: ["conventions", repoId].
   No hook for skill creation here — CreateSkillFromConventionsModal (Task 6)
   reuses useCreateSkill() from hooks/skills.ts directly. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  BulkUpdateConventionsBody,
  ConventionsList,
  UpdateConventionBody,
} from "@devdigest/shared";

export function useConventions(repoId: string | null | undefined) {
  return useQuery({
    queryKey: ["conventions", repoId],
    queryFn: () => api.get<ConventionsList>(`/repos/${repoId}/conventions`),
    enabled: !!repoId,
  });
}

/** Runs (or re-runs) extraction. Seeds the cache directly from the result so
 *  the freshly scanned list renders immediately, without a refetch round-trip. */
export function useExtractConventions(repoId: string) {
  const qc = useQueryClient();
  const key = ["conventions", repoId];
  return useMutation({
    mutationFn: () => api.post<ConventionsList>(`/repos/${repoId}/conventions/extract`),
    onSuccess: (result) => {
      qc.setQueryData(key, result);
    },
  });
}

export interface UpdateConventionInput {
  conventionId: string;
  patch: UpdateConventionBody;
}

/** Edit a single candidate's rule text or status. Optimistic with rollback and
 *  reconciliation on success — same shape as useSetAgentSkills in hooks/skills.ts. */
export function useUpdateConvention(repoId: string) {
  const qc = useQueryClient();
  const key = ["conventions", repoId];
  return useMutation({
    // Same scope id ⇒ TanStack runs these one after another, so a rapid
    // Accept→Reject on one card cannot arrive out of order at the server
    // (same fix as useSetAgentSkills in hooks/skills.ts).
    scope: { id: `convention:${repoId}` },
    mutationFn: ({ conventionId, patch }: UpdateConventionInput) =>
      api.patch<ConventionsList["candidates"][number]>(
        `/repos/${repoId}/conventions/${conventionId}`,
        patch,
      ),
    onMutate: async ({ conventionId, patch }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<ConventionsList>(key);
      if (prev) {
        qc.setQueryData<ConventionsList>(key, {
          ...prev,
          candidates: prev.candidates.map((c) =>
            c.id === conventionId ? { ...c, ...patch } : c,
          ),
        });
      }
      return { prev };
    },
    onError: (_e, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: (data) => {
      // Reconcile with the server's authoritative response — `rule` is
      // server-normalized (trimmed/validated), so the optimistic value from
      // onMutate must not be left standing as the final cache state.
      const current = qc.getQueryData<ConventionsList>(key);
      if (current) {
        qc.setQueryData<ConventionsList>(key, {
          ...current,
          candidates: current.candidates.map((c) => (c.id === data.id ? data : c)),
        });
      }
    },
  });
}

/** Bulk status update across many candidates in one round trip (e.g. "Deselect all"). */
export function useBulkUpdateConventions(repoId: string) {
  const qc = useQueryClient();
  const key = ["conventions", repoId];
  return useMutation({
    mutationFn: (body: BulkUpdateConventionsBody) =>
      api.patch<ConventionsList>(`/repos/${repoId}/conventions`, body),
    onSettled: (result) => {
      if (result) {
        qc.setQueryData(key, result);
      } else {
        qc.invalidateQueries({ queryKey: key });
      }
    },
  });
}
