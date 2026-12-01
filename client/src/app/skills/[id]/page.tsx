/* /skills/:id — one skill. Tab state lives in ?tab=. */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { SkillDetail, toSkillTab } from "./_components/SkillDetail";

export default function SkillPage() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();

  const setTab = (tab: string) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", tab);
    router.replace(`/skills/${id}?${sp.toString()}`);
  };

  return <SkillDetail key={id} id={id} tab={toSkillTab(search.get("tab"))} onTab={setTab} />;
}
