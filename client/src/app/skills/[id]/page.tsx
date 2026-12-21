import { SkillEditor } from "./_components/SkillEditor";

interface ISkillEditorPageProps {
  params: Promise<{ id: string }>;
}

/* Route: /skills/:id (skill editor). Reads the id and renders the editor view;
   the tab lives in ?tab= (config by default). */
export default async function SkillEditorPage({ params }: ISkillEditorPageProps) {
  const { id } = await params;

  return <SkillEditor skillId={id} />;
}
