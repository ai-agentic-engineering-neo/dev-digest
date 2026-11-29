import { Suspense } from "react";
import { SkillsLayout } from "./_components/SkillsLayout";

/* The skills list lives in the layout, so its search survives switching skills.
   Suspense: the layout reads the search params. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <SkillsLayout>{children}</SkillsLayout>
    </Suspense>
  );
}
