import type { TKey } from '../i18n/en';
import { translate } from '../i18n/translate';
import { roleOf, type Role } from './permissions';
import type { ActivityType, Lang } from './types';

const ROLE_KEYS: Record<Role, TKey> = {
  'Super Admin': 'role.superAdmin',
  'Recruitment Lead': 'role.recruitmentLead',
  Recruiter: 'role.recruiter',
  'Hiring Manager': 'role.hiringManager',
  Interviewer: 'role.interviewer',
  Candidate: 'role.candidate',
};

/**
 * A stored role in the UI language. English shows the stored string exactly (legacy "Admin" / "User" included, so the
 * mockup fixture keeps its labels); other languages translate the role it stands for
 * (unknown strings show as stored). Stored values never change.
 */
export function roleLabel(role: string | undefined, lang: Lang): string {
  if (!role) return '';
  if (lang === 'en') return role;
  const known = roleOf(role);
  return known ? translate(lang, ROLE_KEYS[known]) : role;
}

/** An audit action type ("candidate_created") as a short label; English reads as the raw type with spaces. */
export const activityTypeLabel = (type: ActivityType, lang: Lang): string => {
  const key = `audit.type.${type}` as TKey;
  const text = translate(lang, key);
  return text || type.replace(/_/g, ' ');
};
