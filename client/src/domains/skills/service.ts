import type {
  CreateSkillInput,
  Skill,
  SkillImportPreview,
  SkillImportRequest,
  SkillSummary,
} from "@devdigest/shared";
import { api } from "@/lib/api";
import type { IUpdateSkillVariables } from "./types";

export function fetchSkills(): Promise<SkillSummary[]> {
  return api.get<SkillSummary[]>("/skills");
}

export function fetchSkill(id: string): Promise<Skill> {
  return api.get<Skill>(`/skills/${id}`);
}

export function createSkill(input: CreateSkillInput): Promise<Skill> {
  return api.post<Skill>("/skills", input);
}

export function updateSkill({ id, patch }: IUpdateSkillVariables): Promise<Skill> {
  return api.put<Skill>(`/skills/${id}`, patch);
}

export function deleteSkill(id: string): Promise<{ ok: boolean }> {
  return api.del<{ ok: boolean }>(`/skills/${id}`);
}

/** Parses an uploaded .md or .zip on the server. Saves nothing. */
export function previewSkillImport(request: SkillImportRequest): Promise<SkillImportPreview> {
  return api.post<SkillImportPreview>("/skills/import/preview", request);
}
