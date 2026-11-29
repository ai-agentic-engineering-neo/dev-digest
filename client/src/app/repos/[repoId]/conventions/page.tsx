import { ConventionsView } from "./_components/ConventionsView";

/* Route: /repos/:repoId/conventions (Conventions Extractor, Skills Lab). Thin route entry; the
   view, its cards and the "Create skill" modal are colocated under _components/ConventionsView. */
export default function ConventionsPage() {
  return <ConventionsView />;
}
