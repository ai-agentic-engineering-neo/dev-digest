/* hooks/conventions.ts — React Query hooks for the Conventions Extractor page.
   Covers list / extract / PATCH / DELETE / bulk / skill-draft / create-skill. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { ConventionCandidate, Skill } from "@devdigest/shared";

export interface ConventionsListResponse {
  scannedAt: string | null;
  candidates: ConventionCandidate[];
}

export interface ConventionsExtractResponse {
  sampleCount: number;
  scannedAt: string;
  candidates: ConventionCandidate[];
}

export interface ConventionSkillDraft {
  name: string;
  description: string;
  body: string;
  accepted_count: number;
}

export type BulkAction = "acceptAll" | "rejectAll";

const listKey = (repoId: string) => ["conventions", repoId] as const;
const draftKey = (repoId: string) => ["conventions", repoId, "skill-draft"] as const;

export function useConventions(repoId: string | null | undefined) {
  return useQuery({
    queryKey: listKey(repoId ?? ""),
    queryFn: () => api.get<ConventionsListResponse>(`/repos/${repoId}/conventions`),
    enabled: !!repoId,
  });
}

export function useConventionSkillDraft(
  repoId: string | null | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: draftKey(repoId ?? ""),
    queryFn: () => api.get<ConventionSkillDraft>(`/repos/${repoId}/conventions/skill-draft`),
    enabled: !!repoId && enabled,
  });
}

export function useExtractConventions(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<ConventionsExtractResponse>(`/repos/${repoId}/conventions/extract`),
    onSuccess: (data) => {
      // Fold the extract response straight into the list cache so the UI
      // updates without a second round-trip.
      qc.setQueryData<ConventionsListResponse>(listKey(repoId), {
        scannedAt: data.scannedAt,
        candidates: data.candidates,
      });
      qc.invalidateQueries({ queryKey: draftKey(repoId) });
    },
  });
}

export interface UpdateConventionInput {
  conventionId: string;
  patch: { rule?: string; accepted?: boolean };
}

export function useUpdateConvention(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ conventionId, patch }: UpdateConventionInput) =>
      api.patch<ConventionCandidate>(
        `/repos/${repoId}/conventions/${conventionId}`,
        patch,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: listKey(repoId) });
      qc.invalidateQueries({ queryKey: draftKey(repoId) });
    },
  });
}

export function useDeleteConvention(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (conventionId: string) =>
      api.del<void>(`/repos/${repoId}/conventions/${conventionId}`),
    // Optimistic remove: the design calls for the card to disappear immediately.
    onMutate: async (conventionId) => {
      await qc.cancelQueries({ queryKey: listKey(repoId) });
      const prev = qc.getQueryData<ConventionsListResponse>(listKey(repoId));
      if (prev) {
        qc.setQueryData<ConventionsListResponse>(listKey(repoId), {
          ...prev,
          candidates: prev.candidates.filter((c) => c.id !== conventionId),
        });
      }
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(listKey(repoId), ctx.prev);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: listKey(repoId) });
      qc.invalidateQueries({ queryKey: draftKey(repoId) });
    },
  });
}

export function useBulkUpdateConventions(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: BulkAction) =>
      api.post<{ updated: number }>(`/repos/${repoId}/conventions/bulk`, { action }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: listKey(repoId) });
      qc.invalidateQueries({ queryKey: draftKey(repoId) });
    },
  });
}

export interface CreateConventionSkillInput {
  name: string;
  description: string;
  body: string;
}

export function useCreateConventionSkill(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateConventionSkillInput) =>
      api.post<Skill>(`/repos/${repoId}/conventions/skill`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["skills"] });
    },
  });
}
