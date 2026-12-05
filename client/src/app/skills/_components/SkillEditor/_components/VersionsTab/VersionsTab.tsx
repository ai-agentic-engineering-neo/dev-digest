/* VersionsTab — immutable config snapshots written by the server on every
   body/name/description/type change (toggling `enabled` does NOT bump the
   version — same rule as agents). The list is newest-first. */
"use client";

import React from "react";
import { EmptyState, Skeleton } from "@devdigest/ui";
import { useQuery } from "@tanstack/react-query";
import type { Skill } from "@devdigest/shared";
import { api } from "../../../../../../lib/api";
import { s } from "../../styles";

interface SkillVersion {
  skillId: string;
  version: number;
  body: string;
  createdAt: string;
}

export function VersionsTab({ skill }: { skill: Skill }) {
  const { data, isLoading } = useQuery({
    queryKey: ["skill", skill.id, "versions"],
    queryFn: () => api.get<SkillVersion[]>(`/skills/${skill.id}/versions`),
  });

  if (isLoading) return <Skeleton height={60} />;
  if (!data || data.length === 0) {
    return <EmptyState icon="History" title="No versions yet" body="A version is written on every change to the name, description, type, or body." />;
  }

  return (
    <div>
      <div style={s.sectionTitle}>Versions</div>
      <div style={s.sectionDesc}>Immutable config snapshots, newest first. v{skill.version} is current.</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {data.map((v) => (
          <div
            key={v.version}
            style={{
              padding: 14,
              borderRadius: 8,
              border: "1px solid var(--border)",
              background: v.version === skill.version ? "var(--bg-hover)" : "var(--bg-elevated)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>v{v.version}</span>
              {v.version === skill.version && (
                <span
                  style={{
                    fontSize: 11,
                    padding: "1px 6px",
                    borderRadius: 4,
                    background: "var(--ok-bg)",
                    color: "var(--ok)",
                    fontWeight: 600,
                  }}
                >
                  current
                </span>
              )}
              <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--text-muted)" }}>
                {new Date(v.createdAt).toLocaleString()}
              </span>
            </div>
            <pre
              className="mono"
              style={{
                margin: 0,
                padding: 10,
                background: "var(--bg-surface)",
                borderRadius: 6,
                fontSize: 12,
                lineHeight: 1.5,
                maxHeight: 180,
                overflow: "auto",
                whiteSpace: "pre-wrap",
              }}
            >
              {v.body}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}
