import { Suspense } from "react";
import { SkillsListView } from "./_components/SkillsListView";

/* Route: /skills (Skills list). Thin entry; the view reads ?skill= for the
   preview drawer, so it renders inside a Suspense boundary. */
export default function SkillsPage() {
  return (
    <Suspense>
      <SkillsListView />
    </Suspense>
  );
}
