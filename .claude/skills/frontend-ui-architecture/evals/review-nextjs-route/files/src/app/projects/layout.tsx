import { cookies } from "next/headers";
import { redirect } from "next/navigation";

// Auth for everything under /projects lives here.
export default async function ProjectsLayout({ children }: { children: React.ReactNode }) {
  const session = (await cookies()).get("session");
  if (!session) redirect("/login");
  return <>{children}</>;
}
