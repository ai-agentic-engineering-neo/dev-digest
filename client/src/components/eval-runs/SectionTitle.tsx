/* SectionTitle — an icon and an uppercase muted title, with an optional slot on the right. */
import React from "react";
import { Icon, type IconName } from "@devdigest/ui";
import { s } from "./styles";

export function SectionTitle({ icon, children, right }: { icon: IconName; children: React.ReactNode; right?: React.ReactNode }) {
  const I = Icon[icon];
  return (
    <div style={s.sectionHead}>
      <I size={14} />
      <h2 style={s.sectionHeadText}>{children}</h2>
      {right && <div style={s.sectionHeadRight}>{right}</div>}
    </div>
  );
}
