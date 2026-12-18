export interface Token { expiresAt: Date }
export function isExpired(token: Token, now: Date): boolean {
  throw new Error("NOT_IMPLEMENTED");
}
