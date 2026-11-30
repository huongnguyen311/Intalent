import type { User } from './types';

/** The demo user is always Super Admin. */
export const CURRENT_USER_ID = 'u-admin';

/** Display name for a user id; falls back to the raw value (the mockup fixture stores a display name as owner). */
export function userName(users: User[], idOrName: string): string {
  return users.find((u) => u.id === idOrName)?.name ?? idOrName;
}

export { ROLES, type Role } from './permissions';

/** Who can own a CV: active staff, not candidate accounts. */
export const assignableUsers = (users: User[]): User[] => users.filter((u) => u.status === 'Active' && u.role !== 'Candidate');

/** Idle time before a session ends and the user must sign in again (shown read-only in System Config). */
export const SESSION_IDLE = { staffHours: 8, candidateDays: 7 } as const;
