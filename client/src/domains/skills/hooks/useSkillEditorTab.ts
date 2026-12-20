import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SKILL_EDITOR_TABS, type SkillEditorTabType } from "../constants";

function isSkillEditorTab(value: string | null): value is SkillEditorTabType {
  return SKILL_EDITOR_TABS.some((tab) => {
    return tab === value;
  });
}

/** The skill editor tab kept in `?tab=`; unknown values fall back to the first tab. */
export function useSkillEditorTab() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const requestedTab = searchParams.get("tab");
  const tab: SkillEditorTabType = isSkillEditorTab(requestedTab) ? requestedTab : SKILL_EDITOR_TABS[0];

  const setTab = (nextTab: string) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set("tab", nextTab);
    router.replace(`${pathname}?${nextParams.toString()}`);
  };

  return { tab, setTab };
}
