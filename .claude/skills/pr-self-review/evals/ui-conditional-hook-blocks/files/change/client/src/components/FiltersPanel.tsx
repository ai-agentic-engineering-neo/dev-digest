"use client";

import { useState } from "react";

export interface FiltersPanelProps {
  severities: readonly string[];
  onChange: (selected: string[]) => void;
  collapsible?: boolean;
}

export function FiltersPanel({ severities, onChange, collapsible }: FiltersPanelProps) {
  const [selected, setSelected] = useState<string[]>([]);
  if (collapsible) {
    const [open, setOpen] = useState(false);
    if (!open) return <button onClick={() => setOpen(true)}>Filters ({selected.length})</button>;
  }

  function toggle(severity: string) {
    const next = selected.includes(severity) ? selected.filter((s) => s !== severity) : [...selected, severity];
    setSelected(next);
    onChange(next);
  }

  return (
    <fieldset>
      <legend>Severity</legend>
      {severities.map((s, i) => (
        <label key={i}>
          <input type="checkbox" checked={selected.includes(s)} onChange={() => toggle(s)} /> {s}
        </label>
      ))}
    </fieldset>
  );
}
