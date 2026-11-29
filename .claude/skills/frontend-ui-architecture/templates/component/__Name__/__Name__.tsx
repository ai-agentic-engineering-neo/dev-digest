"use client";

import { useTranslations } from "next-intl";
import type { __Entity__ } from "@devdigest/shared";
import { MAX_VISIBLE } from "./constants";
import { visibleItems } from "./helpers";

interface __Name__Props {
  items: __Entity__[];
  onSelect: (id: string) => void;
}

/** One-line purpose of the component (what the user sees and can do). */
export function __Name__({ items, onSelect }: __Name__Props) {
  const t = useTranslations("__ns__");
  const shown = visibleItems(items, MAX_VISIBLE); // domain rule lives in helpers.ts (FUA-C2)

  if (shown.length === 0) {
    return <p className="text-sm text-text-muted">{t("__name__.empty")}</p>;
  }

  return (
    <ul className="flex flex-col gap-2 rounded-md border border-border bg-bg-surface p-3">
      {shown.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="w-full rounded px-2 py-1 text-left text-text-primary hover:bg-bg-hover"
            onClick={() => onSelect(item.id)}
          >
            {item.title}
          </button>
        </li>
      ))}
    </ul>
  );
}
