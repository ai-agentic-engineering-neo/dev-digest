"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@devdigest/ui";
import type { SkillVersion } from "@devdigest/shared";
import { diffLines } from "../../helpers";
import { s } from "./styles";

const SIGN = { same: " ", add: "+", del: "-" } as const;

/** Line diff of an older version against the current body. */
export function DiffDialog({
  from,
  currentVersion,
  currentBody,
  onClose,
}: {
  from: SkillVersion;
  currentVersion: number;
  currentBody: string;
  onClose: () => void;
}) {
  const t = useTranslations("skills");
  const lines = React.useMemo(() => diffLines(from.body, currentBody), [from.body, currentBody]);
  return (
    <Modal
      width={900}
      title={t("versions.diffTitle", { from: from.version, to: currentVersion })}
      onClose={onClose}
    >
      <div style={s.body}>
        {lines.every((l) => l.kind === "same") ? (
          <p style={s.identical}>{t("versions.identical")}</p>
        ) : (
          <div className="mono" style={s.code}>
            {lines.map((l, i) => (
              <div key={i} data-diff={l.kind} style={s.line[l.kind]}>
                <span style={s.sign}>{SIGN[l.kind]}</span>
                <span style={s.text}>{l.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
