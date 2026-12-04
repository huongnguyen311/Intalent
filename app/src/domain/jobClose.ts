import { upcomingRounds } from './rounds';
import { isEnded } from './stages';
import type { Application, Job } from './types';

/** Applications still in the process: not hired, rejected or withdrawn, and not handed off. */
export const inProcess = (apps: Application[]): Application[] => apps.filter((a) => !a.handoff && !isEnded(a.stage));

/**
 * What closing a job does to its pipeline: who gets rejected, who is kept because their offer is already out
 * (HR settles those one by one), and how many upcoming rounds are cancelled with them.
 */
export function closeOutPlan(apps: Application[], now: Date) {
  const active = inProcess(apps);
  const keepOffers = active.filter((a) => a.offer?.status === 'sent');
  const reject = active.filter((a) => a.offer?.status !== 'sent');
  const upcoming = reject.reduce((n, a) => n + upcomingRounds(a, now).length, 0);
  return { reject, keepOffers, upcomingRounds: upcoming };
}

/** Hired count reached the job's headcount (jobs without a headcount never ask). */
export function headcountReached(job: Pick<Job, 'headcount' | 'status'>, hired: number): boolean {
  return job.status === 'open' && !!job.headcount && hired >= job.headcount;
}

/** The "headcount reached, close the job?" banner: shown until HR closes or chooses Later for this hired count. */
export function showFilledBanner(job: Pick<Job, 'headcount' | 'status' | 'filledBannerDismissedAt'>, hired: number): boolean {
  return headcountReached(job, hired) && job.filledBannerDismissedAt !== hired;
}
