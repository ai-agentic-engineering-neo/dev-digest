/** Views of the card. */
export const BLAST_VIEWS = ["tree", "graph"] as const;
export type BlastView = (typeof BLAST_VIEWS)[number];

/** How many symbols of the tree start expanded (the highest-ranked first). */
export const DEFAULT_OPEN = 1;
