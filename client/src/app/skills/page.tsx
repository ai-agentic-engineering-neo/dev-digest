import { Suspense } from "react";
import { SkillsHome } from "./_components/SkillsHome";

/* Route: /skills (no skill selected; ?new=1 is the creation form). */
export default function SkillsPage() {
  return (
    <Suspense>
      <SkillsHome />
    </Suspense>
  );
}
