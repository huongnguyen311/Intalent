import type { Job } from '../domain/types';

/**
 * Which candidate titles fit a seeded job, so the demo never pairs, say, a DevOps engineer with a marketing role.
 * Marketing, QA, Design and Delivery jobs take their own field; engineering jobs take the matching developer roles
 * (frontend → frontend / full-stack, backend → backend / full-stack, mobile → mobile, lead / architect → leads,
 * architects and senior developers). Used by the seed only; the app lets HR add anyone to any job.
 */
export type TitleFamily = 'marketing' | 'qa' | 'design' | 'delivery' | 'engineering';

/** The broad field a candidate title belongs to. */
export function titleFamily(title: string): TitleFamily {
  if (/market/i.test(title)) return 'marketing';
  if (/\bQA\b|tester|test engineer/i.test(title)) return 'qa';
  if (/designer|UI\/UX/i.test(title)) return 'design';
  if (/project manager|business analyst|scrum master|delivery manager/i.test(title)) return 'delivery';
  return 'engineering';
}

const DEPARTMENT_FAMILY: Record<string, TitleFamily> = {
  Marketing: 'marketing', QA: 'qa', Design: 'design', Delivery: 'delivery', Engineering: 'engineering',
};

const FRONT = /front|react|vue|angular|web|UI engineer|full.?stack/i;
const BACK = /back|node|java\b|\.NET|software engineer|full.?stack/i;
const MOBILE = /mobile|flutter|ios|android/i;
const LEAD = /tech lead|architect|engineering lead|principal|full.?stack|back|front/i;

/** The field a job's department hires from (anything unknown counts as engineering). */
export const departmentFamily = (department: string): TitleFamily => DEPARTMENT_FAMILY[department] ?? 'engineering';

/** Whether a candidate with this title is a sensible applicant for the job. */
export function fitsJob(title: string, job: Pick<Job, 'department' | 'title'>): boolean {
  const family = departmentFamily(job.department);
  if (titleFamily(title) !== family) return false;
  if (family !== 'engineering') return true;
  const t = job.title;
  if (/architect/i.test(t)) return /architect|tech lead|engineering lead|principal/i.test(title);
  if (/front/i.test(t)) return FRONT.test(title);
  if (/back|node/i.test(t)) return BACK.test(title);
  if (MOBILE.test(t)) return MOBILE.test(title);
  if (/lead|senior engineer/i.test(t)) return LEAD.test(title);
  if (/devops/i.test(t)) return /devops/i.test(title);
  if (/data/i.test(t)) return /data/i.test(title);
  return true;
}
