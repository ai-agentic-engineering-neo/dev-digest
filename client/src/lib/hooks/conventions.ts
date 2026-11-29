/* hooks/conventions.ts — React Query hooks for the Conventions Extractor (M3): the candidate
   list of a repo, extraction runs, review (accept / reject / edit), and the skill built from
   the accepted candidates. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ConventionCandidate,
  ConventionList,
  ConventionSkillDraft,
  CreateConventionSkillInput,
  ExtractConventionsResult,
  Skill,
  UpdateConventionInput,
} from "@devdigest/shared";
import { api } from "../api";
import { skillKeys } from "./skills";

/** One factory for the conventions domain: generic → specific, so a prefix invalidates a branch. */
export const conventionKeys = {
  all: ["conventions"] as const,
  byRepo: (repoId: string) => [...conventionKeys.all, "repo", repoId] as const,
  list: (repoId: string) => [...conventionKeys.byRepo(repoId), "list"] as const,
  skillDraft: (repoId: string) => [...conventionKeys.byRepo(repoId), "skill-draft"] as const,
};

export function useConventions(repoId: string | null | undefined) {
  return useQuery({
    queryKey: conventionKeys.list(repoId ?? ""),
    queryFn: () => api.get<ConventionList>(`/repos/${repoId}/conventions`),
    enabled: !!repoId,
  });
}

/** Runs one extraction (tens of seconds). The response replaces the cached list. */
export function useExtractConventions(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ExtractConventionsResult>(`/repos/${repoId}/conventions/extract`),
    onSuccess: (result) => {
      qc.setQueryData<ConventionList>(conventionKeys.list(repoId), {
        items: result.items,
        scanned_at: result.scanned_at,
      });
    },
  });
}

export interface UpdateConventionVars {
  id: string;
  patch: UpdateConventionInput;
}

/** The candidate as it will look after `patch`; `accepted` is derived from the status. */
export function applyConventionPatch(c: ConventionCandidate, patch: UpdateConventionInput): ConventionCandidate {
  const status = patch.status ?? c.status;
  return {
    ...c,
    status,
    accepted: status === "accepted",
    rule: patch.rule !== undefined ? patch.rule.trim() : c.rule,
  };
}

interface UpdateConventionContext {
  previous: ConventionList | undefined;
}

/** Accept / reject / reset or edit the rule of one candidate. Optimistic; rolls back on error.
 *  The list is not refetched afterwards, so cards keep their place while the user reviews. */
export function useUpdateConvention(repoId: string) {
  const qc = useQueryClient();
  const key = conventionKeys.list(repoId);
  return useMutation<ConventionCandidate, Error, UpdateConventionVars, UpdateConventionContext>({
    mutationFn: ({ id, patch }) => api.patch<ConventionCandidate>(`/conventions/${id}`, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ConventionList>(key);
      if (previous) {
        qc.setQueryData<ConventionList>(key, {
          ...previous,
          items: previous.items.map((c) => (c.id === id ? applyConventionPatch(c, patch) : c)),
        });
      }
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    onSuccess: (saved) => {
      qc.setQueryData<ConventionList>(key, (list) =>
        list ? { ...list, items: list.items.map((c) => (c.id === saved.id ? saved : c)) } : list,
      );
    },
  });
}

/** The skill draft built on the server from the accepted candidates. Fetched while the modal
 *  is open and never reused: `gcTime: 0` drops it on close, so each open gets a fresh draft. */
export function useConventionSkillDraft(repoId: string, enabled: boolean) {
  return useQuery({
    queryKey: conventionKeys.skillDraft(repoId),
    queryFn: () => api.get<ConventionSkillDraft>(`/repos/${repoId}/conventions/skill-draft`),
    enabled: enabled && !!repoId,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

/** Saves the reviewed draft as a `convention` / `extracted` skill (type and source set by the server). */
export function useCreateConventionSkill(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateConventionSkillInput) =>
      api.post<Skill>(`/repos/${repoId}/conventions/skill`, input),
    onSuccess: (skill) => {
      qc.setQueryData(skillKeys.detail(skill.id), skill);
      void qc.invalidateQueries({ queryKey: skillKeys.all });
    },
  });
}
