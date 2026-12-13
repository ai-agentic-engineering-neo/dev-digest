export interface Session {
  id: string;
  userId: string;
  createdAt: number;
  lastSeenAt: number;
}

export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const ABSOLUTE_TIMEOUT_MS = 12 * 60 * 60 * 1000;

export function createSession(userId: string): Session {
  const now = Date.now();
  return { id: `${userId}-${now.toString(36)}`, userId, createdAt: now, lastSeenAt: now };
}

export function touch(session: Session): Session {
  return { ...session, lastSeenAt: Date.now() };
}

export function isExpired(session: Session): boolean {
  const now = Date.now();
  return (
    now - session.lastSeenAt > IDLE_TIMEOUT_MS ||
    now - session.createdAt > ABSOLUTE_TIMEOUT_MS
  );
}

export function expiresAt(session: Session): Date {
  return new Date(
    Math.min(session.lastSeenAt + IDLE_TIMEOUT_MS, session.createdAt + ABSOLUTE_TIMEOUT_MS),
  );
}
