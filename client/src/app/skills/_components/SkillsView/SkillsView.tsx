/* SkillsView — the Skills Lab page in split-pane form:
     left: searchable, scrollable list of skills (SkillListCard)
     right: selected skill's SkillEditor (Config / Preview / Evals / Stats / Versions)
   Selection + tab live in URL state (?id=…&tab=…) so a shared link opens the
   exact view. "Add Skill" dropdown opens the Create modal or the Import modal. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Button,
  Dropdown,
  EmptyState,
  ErrorState,
  Icon,
  Skeleton,
} from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { AppShell } from "../../../../components/app-shell";
import {
  useSkills,
  useUpdateSkill,
  type SkillWithAgentCount,
} from "../../../../lib/hooks/skills";
import { SkillListCard } from "../SkillListCard";
import { SkillEditor, VALID_TABS } from "../SkillEditor";
import { SkillEditorDialog } from "../SkillEditorDialog";
import { SkillImportDialog } from "../SkillImportDialog";
import { s } from "./styles";

export function SkillsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const update = useUpdateSkill();

  // ---- URL-backed selection + tab -----------------------------------------
  const selectedId = searchParams?.get("id") ?? null;
  const tabParam = searchParams?.get("tab") ?? "config";
  const tab = VALID_TABS.has(tabParam) ? tabParam : "config";

  const setSelectedId = (id: string | null) => {
    const sp = new URLSearchParams(searchParams?.toString());
    if (id) sp.set("id", id);
    else sp.delete("id");
    if (!sp.has("tab")) sp.set("tab", "config");
    router.replace(`/skills?${sp.toString()}`);
  };

  const setTab = (t: string) => {
    const sp = new URLSearchParams(searchParams?.toString());
    sp.set("tab", t);
    router.replace(`/skills?${sp.toString()}`);
  };

  // ---- Local modal + search state -----------------------------------------
  const [creating, setCreating] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const list = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const items: SkillWithAgentCount[] = skills ?? [];
    if (!q) return items;
    return items.filter(
      (sk) =>
        sk.name.toLowerCase().includes(q) ||
        sk.description.toLowerCase().includes(q) ||
        sk.type.toLowerCase().includes(q),
    );
  }, [skills, search]);

  const selected: Skill | undefined = React.useMemo(
    () => (selectedId ? (skills ?? []).find((sk) => sk.id === selectedId) : undefined),
    [skills, selectedId],
  );

  // When the user deletes the currently-selected skill, drop the selection
  // so the right pane doesn't briefly render a stale cached view.
  const onSelectedDeleted = () => setSelectedId(null);

  return (
    <AppShell crumb={[{ label: "Skills Lab" }, { label: "Skills" }]}>
      <div style={s.page}>
        {/* ---------- Left pane -------------------------------------------- */}
        <div style={s.leftPane}>
          <div style={s.leftHeader}>
            <span style={s.leftTitle}>Skills</span>
            <Dropdown
              width={200}
              align="right"
              trigger={
                <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
                  Add Skill
                </Button>
              }
              items={[
                { label: "Create from scratch", icon: "Edit", onClick: () => setCreating(true) },
                { label: "Import from file", icon: "Upload", onClick: () => setImporting(true) },
              ]}
            />
          </div>

          <div style={s.search}>
            <div style={s.searchInner}>
              <Icon.Search size={13} style={s.searchIcon} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search skills…"
                style={s.searchInput}
              />
            </div>
          </div>

          <div style={s.list}>
            {isLoading && (
              <>
                <Skeleton height={76} />
                <Skeleton height={76} />
                <Skeleton height={76} />
              </>
            )}
            {isError && <ErrorState body="Could not load skills." onRetry={() => refetch()} />}
            {!isLoading && !isError && list.length === 0 && (
              <EmptyState
                icon="Sparkles"
                title="No skills yet"
                body="Create or import a skill to get started."
                cta="Create your first skill"
                onCta={() => setCreating(true)}
              />
            )}
            {list.map((sk) => (
              <SkillListCard
                key={sk.id}
                skill={sk}
                active={sk.id === selectedId}
                onClick={() => setSelectedId(sk.id)}
                onToggle={(enabled) => update.mutate({ id: sk.id, patch: { enabled } })}
              />
            ))}
          </div>
        </div>

        {/* ---------- Right pane ------------------------------------------- */}
        <div style={s.rightPane}>
          {selected ? (
            <SkillEditor
              skill={selected}
              tab={tab}
              onTab={setTab}
              onDeleted={onSelectedDeleted}
            />
          ) : (
            <div style={s.emptyRight}>
              <EmptyState
                icon="Sparkles"
                title="Select a skill"
                body="Pick a skill on the left to view its config, preview, stats, and versions."
              />
            </div>
          )}
        </div>
      </div>

      {creating && (
        <SkillEditorDialog
          mode="create"
          onClose={() => setCreating(false)}
          onSaved={(saved) => {
            setCreating(false);
            setSelectedId(saved.id);
          }}
        />
      )}
      {importing && (
        <SkillImportDialog onClose={() => setImporting(false)} />
      )}
    </AppShell>
  );
}
