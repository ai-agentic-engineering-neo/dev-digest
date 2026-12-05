/* StatsTab — "how is this skill being used?"
   The only metric the lab ground truth has is how many agents link this
   skill; pull / accept rates would require aggregating run outcomes per-
   skill, which is a later milestone. The cards render those slots as
   placeholders so the layout matches the design and later hooks plug in
   without a layout shift. */
"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkillAgents } from "../../../../../../lib/hooks/skills";
import { s } from "../../styles";

function StatCard({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div style={s.statCard}>
      <div style={s.statLabel}>{label}</div>
      <div style={s.statValue}>{value}</div>
      {hint && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{hint}</div>}
    </div>
  );
}

export function StatsTab({ skill }: { skill: Skill }) {
  const { data: agents } = useSkillAgents(skill.id);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={s.sectionTitle}>Stats</div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: 14,
        }}
      >
        <StatCard
          label="Used by"
          value={
            <span>
              {agents?.length ?? 0} <span style={{ fontSize: 14, color: "var(--text-muted)" }}>agents</span>
            </span>
          }
        />
        <StatCard label="Pull frequency" value={<span style={{ color: "var(--text-muted)" }}>—</span>} hint="Available after first review runs" />
        <StatCard label="Accept rate" value={<span style={{ color: "var(--text-muted)" }}>—</span>} hint="Available after first review runs" />
        <StatCard label="Findings (30d)" value={<span style={{ color: "var(--text-muted)" }}>—</span>} hint="Available after first review runs" />
      </div>

      <div
        style={{
          padding: 16,
          borderRadius: 10,
          border: "1px solid var(--border)",
          background: "var(--bg-elevated)",
        }}
      >
        <div
          style={{
            fontSize: 11,
            textTransform: "uppercase",
            letterSpacing: "0.07em",
            color: "var(--text-muted)",
            fontWeight: 600,
            marginBottom: 12,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon.Users size={13} />
          Agents using this skill
        </div>
        {agents && agents.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {agents.map((a) => (
              <Link
                key={a.agent_id}
                href={`/agents/${a.agent_id}?tab=skills`}
                style={{
                  padding: "10px 12px",
                  border: "1px solid var(--border)",
                  borderRadius: 7,
                  background: "var(--bg-surface)",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  textDecoration: "none",
                  color: "var(--text-primary)",
                }}
              >
                <Icon.Cpu size={14} style={{ color: "var(--accent)" }} />
                <span style={{ flex: 1 }}>{a.agent_name}</span>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Open</span>
              </Link>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
            Not linked to any agent yet. Open an agent's Skills tab to attach this skill.
          </div>
        )}
      </div>
    </div>
  );
}
