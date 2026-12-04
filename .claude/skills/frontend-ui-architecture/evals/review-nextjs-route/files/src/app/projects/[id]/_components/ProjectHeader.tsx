import { formatStatValue } from "../../../dashboard/_components/StatCard/helpers";

export function ProjectHeader({ project }: { project: any }) {
  return (
    <header>
      <h1>{project.name}</h1>
      <span>{formatStatValue(project.openReviews)} open reviews</span>
    </header>
  );
}
