/** Line styling per diff kind (token classes). */
export const DIFF_CLASS = {
  same: "text-text-secondary",
  add: "bg-ok-bg text-ok",
  del: "bg-crit-bg text-crit",
} as const;

/** Gutter mark per diff kind. */
export const DIFF_MARK = { same: " ", add: "+", del: "-" } as const;
