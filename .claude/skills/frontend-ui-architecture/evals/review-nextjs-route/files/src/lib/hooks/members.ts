"use client";
import { useQuery } from "@tanstack/react-query";

export function useProjectMembers(projectId: string) {
  return useQuery({
    queryKey: ["members", projectId],
    queryFn: () => fetch(`/api/projects/${projectId}/members`).then((r) => r.json() as Promise<Array<{ id: string; name: string; role: string }>>),
  });
}
