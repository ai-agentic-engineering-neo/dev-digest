// Thin route entry (FUA-P1, FUA-N1): a Server Component that reads params and
// renders one client View. No queries, no cache access, no skeleton/error markup.
import { __Route__View } from "./_components/__Route__View";

export default async function __Route__Page({
  params,
}: {
  params: Promise<{ repoId: string; number: string }>;
}) {
  const { repoId, number } = await params;
  return <__Route__View repoId={repoId} prNumber={Number(number)} />;
}
