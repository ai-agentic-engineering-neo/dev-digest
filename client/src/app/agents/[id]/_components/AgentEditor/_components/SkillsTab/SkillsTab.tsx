/* SkillsTab — per-agent skill linking + ordering.
     - Checkbox toggles link/unlink (option (a): the checkbox IS membership).
     - Linked skills sit at the top in their saved order, each with up/down
       controls so the prompt's block sequence can be changed without a drag
       library. Unlinked skills follow below, alpha-sorted by name.
     - A globally-disabled skill (toggled off on /skills) is shown here with
       an orange hint — linking it is allowed, but it still won't be appended
       to any prompt until it's re-enabled globally. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, EmptyState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { TYPE_BADGE } from "../../../../../../../lib/skill-badge";
import {
  useAgentSkills,
  useSetAgentSkills,
  useSkills,
  type SkillWithAgentCount,
} from "../../../../../../../lib/hooks/skills";
import { s } from "./styles";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("skills");
  const { data: workspaceSkills, isLoading } = useSkills();
  const { data: agentSkills } = useAgentSkills(agent.id);
  const setSkills = useSetAgentSkills(agent.id);

  const [filter, setFilter] = React.useState("");

  // Ordered list of linked skill IDs (server source of truth), used both for
  // the UI order AND as the write payload on reorder / link / unlink.
  const linkedIds = React.useMemo(() => {
    const links = (agentSkills ?? []).slice().sort((a, b) => a.order - b.order);
    return links.map((l) => l.skill_id);
  }, [agentSkills]);

  const bySkillId = React.useMemo(() => {
    const m = new Map<string, SkillWithAgentCount>();
    for (const sk of workspaceSkills ?? []) m.set(sk.id, sk);
    return m;
  }, [workspaceSkills]);

  // Filter applies to BOTH linked and unlinked rows (the list is single-level).
  const match = (sk: SkillWithAgentCount) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      sk.name.toLowerCase().includes(q) ||
      sk.description.toLowerCase().includes(q) ||
      sk.type.toLowerCase().includes(q)
    );
  };

  const linked = linkedIds
    .map((id) => bySkillId.get(id))
    .filter((sk): sk is SkillWithAgentCount => !!sk && match(sk));

  const unlinked = (workspaceSkills ?? [])
    .filter((sk) => !linkedIds.includes(sk.id) && match(sk))
    .sort((a, b) => a.name.localeCompare(b.name));

  const enabledLinkedCount = linked.filter((sk) => sk.enabled).length;

  const writeOrder = (nextIds: string[]) => setSkills.mutate(nextIds);

  const toggle = (sk: SkillWithAgentCount) => {
    if (linkedIds.includes(sk.id)) {
      writeOrder(linkedIds.filter((id) => id !== sk.id));
    } else {
      writeOrder([...linkedIds, sk.id]);
    }
  };

  const move = (skillId: string, direction: -1 | 1) => {
    const idx = linkedIds.indexOf(skillId);
    if (idx === -1) return;
    const next = linkedIds.slice();
    const target = idx + direction;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target]!, next[idx]!];
    writeOrder(next);
  };

  return (
    <div>
      <div style={s.header}>
        <span style={s.title}>{t("page.heading")}</span>
        <span style={s.countBadge}>
          {enabledLinkedCount} of {workspaceSkills?.length ?? 0} enabled
        </span>
        <div style={s.filter}>
          <Icon.Search size={12} style={{ color: "var(--text-muted)" }} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter skills…"
            style={s.filterInput}
          />
        </div>
      </div>
      <div style={s.subtitle}>
        Order matters — earlier skills appear earlier in the assembled prompt. Toggle a row to
        link/unlink; use the arrows to reorder linked skills. Globally-disabled skills are
        skipped at runtime.
      </div>

      {isLoading && <Skeleton height={60} />}

      {!isLoading && (workspaceSkills?.length ?? 0) === 0 && (
        <EmptyState
          icon="Sparkles"
          title="No skills in this workspace"
          body="Head to Skills Lab to create or import skills, then come back to link them here."
        />
      )}

      {!isLoading && (workspaceSkills?.length ?? 0) > 0 && (
        <div style={s.list}>
          {linked.map((sk, i) => (
            <SkillRow
              key={sk.id}
              skill={sk}
              linked
              order={i + 1}
              canUp={i > 0}
              canDown={i < linked.length - 1}
              onToggle={() => toggle(sk)}
              onUp={() => move(sk.id, -1)}
              onDown={() => move(sk.id, +1)}
            />
          ))}
          {linked.length > 0 && unlinked.length > 0 && (
            <div
              style={{
                fontSize: 11,
                textTransform: "uppercase",
                letterSpacing: "0.07em",
                color: "var(--text-muted)",
                fontWeight: 600,
                padding: "10px 4px 2px",
              }}
            >
              Not linked
            </div>
          )}
          {unlinked.map((sk) => (
            <SkillRow key={sk.id} skill={sk} linked={false} onToggle={() => toggle(sk)} />
          ))}
          {linked.length === 0 && unlinked.length === 0 && (
            <div style={{ fontSize: 13, color: "var(--text-muted)", padding: "12px 4px" }}>
              No skills match "{filter}".
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SkillRow({
  skill,
  linked,
  order,
  canUp,
  canDown,
  onToggle,
  onUp,
  onDown,
}: {
  skill: SkillWithAgentCount;
  linked: boolean;
  order?: number;
  canUp?: boolean;
  canDown?: boolean;
  onToggle: () => void;
  onUp?: () => void;
  onDown?: () => void;
}) {
  const badge = TYPE_BADGE[skill.type] ?? TYPE_BADGE.custom!;
  return (
    <div style={s.row(linked)}>
      {linked ? (
        <div style={s.handle}>
          <button type="button" style={s.arrowBtn(!canUp)} onClick={onUp} disabled={!canUp} aria-label="Move up">
            <Icon.ArrowUp size={11} />
          </button>
          <button
            type="button"
            style={s.arrowBtn(!canDown)}
            onClick={onDown}
            disabled={!canDown}
            aria-label="Move down"
          >
            <Icon.ArrowDown size={11} />
          </button>
        </div>
      ) : (
        <div style={s.handleGhost} />
      )}
      <button
        type="button"
        role="checkbox"
        aria-checked={linked}
        onClick={onToggle}
        style={s.checkbox(linked)}
      >
        {linked && <Icon.Check size={11} />}
      </button>
      {linked && (
        <span style={{ fontSize: 11, color: "var(--text-muted)", width: 14, textAlign: "right" }}>
          {order}
        </span>
      )}
      <span style={s.skillName}>{skill.name}</span>
      {!skill.enabled && (
        <Badge color="var(--warn)" bg="var(--warn-bg)">
          disabled globally
        </Badge>
      )}
      <Badge color={badge.color} bg={badge.bg}>
        {skill.type}
      </Badge>
    </div>
  );
}
