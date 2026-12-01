"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@devdigest/ui";
import type { SkillVersion } from "@devdigest/shared";
import { diffLines } from "@/app/skills/[id]/_components/SkillDetail/_components/VersionsTab/helpers";
import { s } from "./styles";

const SIGN = { same: " ", add: "+", del: "-" } as const;
/** `ins` / `del` tell assistive technology what the colour and sign show. */
const LINE_TAG = { same: "div", add: "ins", del: "del" } as const;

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
            {lines.map((l, i) => {
              const Line = LINE_TAG[l.kind];
              return (
                <Line key={i} style={s.line[l.kind]}>
                  <span style={s.sign}>{SIGN[l.kind]}</span>
                  <span style={s.text}>{l.text}</span>
                </Line>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
