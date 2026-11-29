/** The orders of the Files changed tab, in the order the switch shows them. */
export const DIFF_ORDERS = ["smart", "original"] as const;

export type DiffOrder = (typeof DIFF_ORDERS)[number];
