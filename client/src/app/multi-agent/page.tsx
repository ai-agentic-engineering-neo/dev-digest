/* /multi-agent — Configure run. Thin route entry; the view and its parts live
   under _components/ConfigureRun. useSearchParams needs a Suspense boundary. */
import { Suspense } from "react";
import { ConfigureRun } from "./_components/ConfigureRun";

export default function MultiAgentPage() {
  return (
    <Suspense>
      <ConfigureRun />
    </Suspense>
  );
}
