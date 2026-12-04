import { StatCard } from "./_components/StatCard/StatCard";

export default async function DashboardPage() {
  const res = await fetch("http://localhost:3000/api/projects", { cache: "no-store" });
  const projects: Array<{ id: string; name: string; openReviews: number }> = await res.json();
  return (
    <main>
      {projects.map((p) => (
        <StatCard key={p.id} label={p.name} value={p.openReviews} />
      ))}
    </main>
  );
}
