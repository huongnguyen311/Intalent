import type { TKey } from '../i18n/en';
import { localDay } from './filters';
import { lastCvAt } from './poolQuality';
import type { Application, Candidate, Job, User } from './types';
import { userName } from './users';

export interface PoolCsvContext {
  /** Email and phone go out only when PII is unlocked and the role holds `pii.export` (Super Admin / Lead). */
  withPii: boolean;
  users: User[];
  jobs: Job[];
  /** Open applications per candidate (see activeApplicationsByCandidate). */
  active: Map<string, Application[]>;
  /** Header labels and Yes/No follow the UI language. */
  t: (key: TKey) => string;
}

/**
 * One CSV row per candidate, for the pool's export (the selected rows, or everything the current filters match).
 * "Added to pool" is the local day the profile was created (yyyy-MM-dd, the day the pool's date filter counts) and
 * "CV updated" the local day of the newest CV, in the same format so spreadsheets sort both;
 * "Source" is the candidate's source as the profile shows it.
 */
export function poolCsvRows(candidates: Candidate[], ctx: PoolCsvContext): Record<string, string>[] {
  const { t, withPii, users, jobs, active } = ctx;
  return candidates.map((c) => ({
    [t('candidates.csv.name')]: c.name,
    [t('candidates.csv.title')]: c.title,
    ...(withPii ? { [t('candidates.csv.email')]: c.email, [t('candidates.csv.phone')]: c.phone } : {}),
    [t('candidates.csv.seniority')]: c.seniority,
    [t('candidates.csv.english')]: c.english,
    [t('candidates.csv.skills')]: c.skills.join('; '),
    [t('candidates.csv.location')]: c.location ?? '',
    [t('candidates.csv.openToWork')]: c.openToWork ? t('candidates.csv.yes') : t('candidates.csv.no'),
    [t('candidates.csv.owner')]: userName(users, c.cvOwner),
    [t('candidates.csv.tags')]: c.tags.join('; '),
    [t('candidates.csv.cvUpdated')]: localDay(lastCvAt(c)),
    [t('candidates.csv.added')]: localDay(c.createdAt),
    [t('candidates.csv.source')]: c.source ?? '',
    [t('candidates.csv.pipeline')]: (active.get(c.id) ?? []).map((a) => jobs.find((j) => j.id === a.jobId)?.title ?? a.jobId).join('; '),
  }));
}

/** `ung-vien.csv`, or with the "Added to pool" range: `ung-vien_2026-11-01_2026-11-30.csv`, `ung-vien_from-2026-11-01.csv`. */
export function poolCsvFileName(from?: string, to?: string): string {
  if (from && to) return `ung-vien_${from}_${to}.csv`;
  if (from) return `ung-vien_from-${from}.csv`;
  if (to) return `ung-vien_to-${to}.csv`;
  return 'ung-vien.csv';
}
