/* Disagreements — "Where agents disagree": every flagged location with one take
   per agent of the run. Hidden for a single-agent run. All text is rendered as text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { Conflict, ConflictTake } from "@devdigest/shared";
import { s } from "../../styles";

function TakeText({ take }: { take: ConflictTake }) {
  const t = useTranslations("runs");
  if (take.verdict === "ignored") return <>{t("conflicts.didNotFlag")}</>;
  if (take.verdict === "did_not_run") return <>{t("conflicts.didNotRun")}</>;
  if (take.verdict === "pending") return <>{t("conflicts.pending")}</>;
  return (
    <>
      {take.verdict} — {take.note}
    </>
  );
}

export function Disagreements({ conflicts, agentCount }: { conflicts: Conflict[]; agentCount: number }) {
  const t = useTranslations("runs");
  const [onlyConflicts, setOnlyConflicts] = React.useState(true);
  const switchId = React.useId();
  if (agentCount <= 1) return null;

  const shown = onlyConflicts ? conflicts.filter((c) => c.conflict) : conflicts;

  return (
    <section style={s.dis} aria-labelledby={`${switchId}-title`}>
      <div style={s.disHead}>
        <h2 id={`${switchId}-title`} style={s.disTitle}>
          {t("conflicts.title")}
        </h2>
        <label htmlFor={switchId} style={s.disSwitch}>
          <input
            id={switchId}
            type="checkbox"
            role="switch"
            checked={onlyConflicts}
            onChange={(e) => setOnlyConflicts(e.target.checked)}
          />
          {t("conflicts.onlyConflicts")}
        </label>
      </div>

      {shown.length === 0 ? (
        <div style={s.note}>{t("conflicts.empty")}</div>
      ) : (
        shown.map((c) => (
          <div key={c.key} style={s.disRow}>
            <div>
              <span className="mono" style={s.findingLoc}>
                {t("conflicts.location", { file: c.file, line: c.line })}
              </span>{" "}
              <span style={s.findingTitle}>{c.title}</span>
            </div>
            <ul style={{ ...s.disTakes, listStyle: "none", margin: 0, padding: 0 }}>
              {c.takes.map((take) => (
                <li key={take.run_id}>
                  <strong>{take.persona}</strong>: <TakeText take={take} />
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
