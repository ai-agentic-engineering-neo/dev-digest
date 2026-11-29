"use client";

import { useState } from "react";

export interface FiltersPanelProps {
  severities: readonly string[];
  onChange: (selected: string[]) => void;
}

export function FiltersPanel({ severities, onChange }: FiltersPanelProps) {
  const [selected, setSelected] = useState<string[]>([]);

  function toggle(severity: string) {
    const next = selected.includes(severity) ? selected.filter((s) => s !== severity) : [...selected, severity];
    setSelected(next);
    onChange(next);
  }

  return (
    <fieldset>
      <legend>Severity</legend>
      {severities.map((s) => (
        <label key={s}>
          <input type="checkbox" checked={selected.includes(s)} onChange={() => toggle(s)} /> {s}
        </label>
      ))}
    </fieldset>
  );
}
