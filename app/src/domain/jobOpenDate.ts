import type { Job } from './types';

/** A job has been published once it left draft / approval; only then does it carry an open date. */
export const isPublished = (status: Job['status']): boolean => status !== 'draft' && status !== 'pending_approval';

/**
 * When the job's clock started: its open date once published, else when approval was asked for or it was last edited.
 * Used for age / sort math, never shown as an "opened" date.
 */
export const jobStartedAt = (job: Pick<Job, 'openedAt' | 'approval' | 'updatedAt'>): string =>
  job.openedAt || job.approval?.requestedAt || job.updatedAt || '';
