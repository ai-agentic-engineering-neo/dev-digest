import { Suspense } from "react";
import { AgentsLayout } from "./_components/AgentsLayout";

/* The agents list and the editor live in the layout (see AgentsLayout).
   Suspense: the layout reads the search params. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <AgentsLayout>{children}</AgentsLayout>
    </Suspense>
  );
}
