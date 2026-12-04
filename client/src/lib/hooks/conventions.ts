/* hooks/conventions.ts — React Query hooks for the Conventions page: run an
   extraction, list a repo's candidates, edit / accept / reject them. The skill
   built from accepted candidates is saved with useCreateSkill (hooks/skills). */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  ConventionCandidate,
  ExtractConventionsResult,
  UpdateConventionInput,
} from "@devdigest/shared";

export const conventionKeys = {
  list: (repoId: string | null | undefined) => ["conventions", repoId] as const,
};

export function useConventions(repoId: string | null | undefined) {
  return useQuery({
    queryKey: conventionKeys.list(repoId),
    queryFn: () => api.get<ConventionCandidate[]>(`/repos/${repoId}/conventions`),
    enabled: !!repoId,
  });
}

/** Re-scan: the server replaces every candidate of the repo with the verified new set. */
export function useExtractConventions(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ExtractConventionsResult>(`/repos/${repoId}/conventions/extract`),
    onSuccess: (data) => qc.setQueryData(conventionKeys.list(repoId), data.candidates),
  });
}

/** Edit the rule text and/or accept/reject one candidate. Optimistic, rolled back on error. */
export function useUpdateConvention(repoId: string) {
  const qc = useQueryClient();
  const key = conventionKeys.list(repoId);
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateConventionInput }) =>
      api.patch<ConventionCandidate>(`/conventions/${id}`, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<ConventionCandidate[]>(key);
      if (prev) qc.setQueryData(key, prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: (data) => {
      qc.setQueryData<ConventionCandidate[]>(key, (list) =>
        list?.map((c) => (c.id === data.id ? data : c)),
      );
    },
  });
}

/** Reject = discard one candidate (DELETE). Optimistic: the card disappears at once. */
export function useDeleteConvention(repoId: string) {
  const qc = useQueryClient();
  const key = conventionKeys.list(repoId);
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: true }>(`/conventions/${id}`),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<ConventionCandidate[]>(key);
      if (prev) qc.setQueryData(key, prev.filter((c) => c.id !== id));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
  });
}

/** Accept or reject every candidate of the repo ("Accept all" / "Deselect all"). */
export function useSetConventionsAccepted(repoId: string) {
  const qc = useQueryClient();
  const key = conventionKeys.list(repoId);
  return useMutation({
    mutationFn: (accepted: boolean) =>
      api.patch<ConventionCandidate[]>(`/repos/${repoId}/conventions`, { accepted }),
    onMutate: async (accepted) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<ConventionCandidate[]>(key);
      if (prev) qc.setQueryData(key, prev.map((c) => ({ ...c, accepted })));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSuccess: (data) => qc.setQueryData(key, data),
  });
}
