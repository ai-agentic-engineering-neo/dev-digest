import { Suspense } from "react";
import { SkillEditorView } from "../_components/SkillEditorView";

/* Route: /skills/:id — skill editor (list + Config/Preview/Versions/Stats tabs
   in ?tab=). `new` opens it in create mode. Suspense: the view reads search params. */
export default async function SkillEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <SkillEditorView id={id} />
    </Suspense>
  );
}
