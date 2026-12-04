"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getProject, deleteProject } from "./actions";
import { ProjectHeader } from "./_components/ProjectHeader";
import { useProjectMembers } from "@/lib/hooks";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const project = useQuery({ queryKey: ["project", id], queryFn: () => getProject(id) });
  const members = useProjectMembers(id);

  if (project.isPending) return <p>Loading…</p>;
  if (!project.data) return <p>Not found</p>;

  const isStale = Date.now() - new Date(project.data.updatedAt).getTime() > 1000 * 60 * 60 * 24 * 30;
  const canArchive = project.data.openReviews === 0 && !project.data.archived && members.data?.some((m) => m.role === "owner");

  return (
    <main>
      <ProjectHeader project={project.data} />
      {isStale && <p>This project has not been updated for 30 days.</p>}
      <section>
        <h2>Description</h2>
        <article>{project.data.description}</article>
        <h2>Members</h2>
        <ul>{members.data?.map((m) => <li key={m.id}>{m.name} ({m.role})</li>)}</ul>
      </section>
      {canArchive && <button onClick={() => deleteProject(id)}>Archive</button>}
    </main>
  );
}
