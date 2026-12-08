export interface Session {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export function createSession(userId: string, ttlMs: number): Session {
  if (!userId) throw new Error('userId is required');
  if (ttlMs <= 0) throw new Error('ttlMs must be positive');
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    userId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlMs).toISOString(),
  };
}

export function isExpired(session: Session): boolean {
  return Date.now() >= Date.parse(session.expiresAt);
}

export function remainingMs(session: Session): number {
  return Math.max(0, Date.parse(session.expiresAt) - Date.now());
}
