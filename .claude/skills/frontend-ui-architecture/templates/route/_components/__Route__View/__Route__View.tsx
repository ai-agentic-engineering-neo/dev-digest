"use client";

// Route view: owns the screen's data hooks, URL state and loading/error/empty
// states. The client boundary starts here, not in page.tsx (FUA-N1).
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { use__Entity__ } from "@/lib/hooks/__domain__";
import { __Name__ } from "../__Name__";

interface __Route__ViewProps {
  repoId: string;
  prNumber: number;
}

export function __Route__View({ repoId, prNumber }: __Route__ViewProps) {
  const t = useTranslations("__ns__");
  const router = useRouter();
  const search = useSearchParams();
  const { data, isLoading, isError, refetch } = use__Entity__(repoId, prNumber);

  // Navigable/shareable state lives in the URL (FUA-D5).
  const selected = search.get("item");
  const select = (id: string) => router.replace(`?item=${encodeURIComponent(id)}`);

  const crumb = [
    { label: t("crumb.list"), href: `/repos/${repoId}/pulls` },
    { label: `#${prNumber}`, mono: true },
  ];

  if (isLoading) {
    return (
      <AppShell crumb={crumb}>
        <div className="mx-auto flex max-w-[1080px] flex-col gap-4 px-8 py-7">
          <Skeleton height={28} width={420} />
          <Skeleton height={200} />
        </div>
      </AppShell>
    );
  }

  if (isError || !data) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState fullScreen title={t("loadError.title")} body={t("loadError.body")} onRetry={() => refetch()} />
      </AppShell>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div className="mx-auto flex max-w-[1080px] flex-col gap-6 px-8 pb-11 pt-6">
        <__Name__ items={data.items} onSelect={select} />
        {selected && <p className="text-sm text-text-secondary">{t("selected", { id: selected })}</p>}
      </div>
    </AppShell>
  );
}
