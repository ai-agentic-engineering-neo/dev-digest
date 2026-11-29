/* hooks/conventions.ts — React Query hooks for /repos/:id/conventions (M2). */
"use client";

import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { skillKeys } from "./skills";
import type {
  ConventionCandidate,
  ConventionExtractResult,
  ConventionList,
  ConventionSkillDraft,
  CreateConventionSkillInput,
  CreatedConventionSkill,
  UpdateConventionInput,
} from "@devdigest/shared";

export const conventionKeys = {
  list: (repoId: string) => ["conventions", repoId] as const,
  extract: (repoId: string) => ["extract-conventions", repoId] as const,
  update: (repoId: string) => ["update-convention", repoId] as const,
  skillPreview: (repoId: string) => ["convention-skill-preview", repoId] as const,
};

export function useConventions(repoId: string) {
  return useQuery({
    queryKey: conventionKeys.list(repoId),
    queryFn: () => api.get<ConventionList>(`/repos/${repoId}/conventions`),
  });
}

/** Run the (synchronous) extraction. `isScanning` survives leaving and re-opening the page. */
export function useExtractConventions(repoId: string) {
  const qc = useQueryClient();
  const mutationKey = conventionKeys.extract(repoId);
  const mutation = useMutation({
    mutationKey,
    mutationFn: () => api.post<ConventionExtractResult>(`/repos/${repoId}/conventions/extract`),
    onSuccess: async ({ items, scan }) => {
      const queryKey = conventionKeys.list(repoId);
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<ConventionList>(queryKey, { items, scan });
    },
  });
  const isScanning = useIsMutating({ mutationKey }) > 0;
  return { extract: () => mutation.mutate(), isScanning, error: mutation.error };
}

/**
 * Accept, reject or edit one convention: optimistic, one request at a time (so the server applies the
 * clicks in order), and the list is re-read only after the last pending request.
 */
export function useUpdateConvention(repoId: string) {
  const qc = useQueryClient();
  const mutationKey = conventionKeys.update(repoId);
  const queryKey = conventionKeys.list(repoId);
  const replace = (id: string, change: (c: ConventionCandidate) => ConventionCandidate) =>
    qc.setQueryData<ConventionList>(queryKey, (list) =>
      list ? { ...list, items: list.items.map((c) => (c.id === id ? change(c) : c)) } : list,
    );

  return useMutation({
    mutationKey,
    scope: { id: `update-convention:${repoId}` },
    mutationFn: ({ id, patch }: { id: string; patch: UpdateConventionInput }) =>
      api.patch<ConventionCandidate>(`/repos/${repoId}/conventions/${id}`, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData<ConventionList>(queryKey)?.items.find((c) => c.id === id);
      replace(id, (c) => {
        const status = patch.status ?? c.status;
        return { ...c, rule: patch.rule ?? c.rule, status, accepted: status === "accepted" };
      });
      return { previous };
    },
    onError: (_error, { id }, context) => {
      const previous = context?.previous;
      if (previous) replace(id, () => previous);
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey }) > 1) return;
      void qc.invalidateQueries({ queryKey });
    },
  });
}

/** The skill the accepted conventions would make. Never cached between two openings. */
export function useConventionSkillPreview(repoId: string) {
  return useQuery({
    queryKey: conventionKeys.skillPreview(repoId),
    queryFn: () => api.get<ConventionSkillDraft>(`/repos/${repoId}/conventions/skill-preview`),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

export function useCreateConventionSkill(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateConventionSkillInput) =>
      api.post<CreatedConventionSkill>(`/repos/${repoId}/conventions/skill`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: skillKeys.list }),
  });
}
