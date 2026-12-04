/* Route: /skills — Skills list + "Select a skill" prompt. Opens the first
   skill when there is one. Thin entry: the view lives in _components. */
import { SkillsIndexView } from "./_components/SkillsIndexView";

export default function SkillsPage() {
  return <SkillsIndexView />;
}
