/* hooks/conventions.ts — React Query hooks for /repos/:id/conventions (M2). */
"use client";

import {
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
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

/** Run the (synchronous) extraction. `isScanning` and `error` survive leaving and re-opening the page. */
export function useExtractConventions(repoId: string) {
  const qc = useQueryClient();
  const mutationKey = conventionKeys.extract(repoId);
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: () => api.post<ConventionExtractResult>(`/repos/${repoId}/conventions/extract`),
    onSuccess: async ({ items, scan }) => {
      const queryKey = conventionKeys.list(repoId);
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<ConventionList>(queryKey, { items, scan });
    },
  });
  const isScanning = useIsMutating({ mutationKey }) > 0;
  // The latest scan of any mount: a newer running or successful one hides an older failure.
  const latest = useMutationState({
    filters: { mutationKey },
    select: (m) => m.state.error,
  }).at(-1);
  return { extract: () => mutate(), isScanning, error: latest ?? null };
}

type UpdateVariables = { id: string; patch: UpdateConventionInput };

function applyPatch(c: ConventionCandidate, patch: UpdateConventionInput): ConventionCandidate {
  const status = patch.status ?? c.status;
  return { ...c, rule: patch.rule ?? c.rule, status, accepted: status === "accepted" };
}

/** Per convention with pending updates: the row as the server last confirmed it. */
const confirmedRows = new WeakMap<QueryClient, Map<string, ConventionCandidate>>();

function confirmedRowsOf(qc: QueryClient) {
  let rows = confirmedRows.get(qc);
  if (!rows) confirmedRows.set(qc, (rows = new Map()));
  return rows;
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
    mutationFn: ({ id, patch }: UpdateVariables) =>
      api.patch<ConventionCandidate>(`/repos/${repoId}/conventions/${id}`, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey });
      const rows = confirmedRowsOf(qc);
      const current = qc.getQueryData<ConventionList>(queryKey)?.items.find((c) => c.id === id);
      // Only the first of the pending updates sees a row without optimistic patches.
      if (current && !rows.has(id)) rows.set(id, current);
      replace(id, (c) => applyPatch(c, patch));
    },
    // The row becomes what the server confirmed plus the patches still waiting, in click order.
    onSettled: (saved, _error, variables) => {
      const { id } = variables;
      const rows = confirmedRowsOf(qc);
      // This mutation still counts as pending here.
      const others = qc
        .getMutationCache()
        .findAll({ mutationKey, status: "pending" })
        .map((m) => m.state.variables as UpdateVariables)
        .filter((v) => v !== variables);
      const waiting = others.filter((v) => v.id === id);
      const confirmed = saved ?? rows.get(id);
      if (confirmed) {
        rows.set(id, confirmed);
        replace(id, () => waiting.reduce((c, v) => applyPatch(c, v.patch), confirmed));
      }
      if (waiting.length === 0) rows.delete(id);
      if (others.length === 0) void qc.invalidateQueries({ queryKey });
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
