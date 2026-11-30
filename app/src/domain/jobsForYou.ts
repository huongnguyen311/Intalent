import { requirementsForJob } from './aiEvaluation';
import { scoreCandidate } from './scoring';
import type { Application, Candidate, DemoState, Job } from './types';

export interface JobForYou {
  job: Job;
  /** 0..100, the same candidate-to-JD score the AI evaluation and JD Matching use. */
  score: number;
  /** Required skills the candidate already has. */
  have: string[];
}

/** Below this the portal stays quiet rather than suggest a poor fit. */
export const JOBS_FOR_YOU_MIN = 50;

/**
 * "Jobs for you" in the candidate portal: open jobs the candidate has not applied to, scored against each job's JD
 * with the matcher HR uses, best first. Jobs whose JD has no criteria are skipped (there is nothing to match on).
 */
export function jobsForCandidate(
  c: Candidate,
  state: Pick<DemoState, 'jobs' | 'jds' | 'taxonomy'> & { applications: Pick<Application, 'candidateId' | 'jobId'>[] },
  limit = 5,
): JobForYou[] {
  const applied = new Set(state.applications.filter((a) => a.candidateId === c.id).map((a) => a.jobId));
  return state.jobs
    .filter((j) => j.status === 'open' && !applied.has(j.id))
    .flatMap((job) => {
      const req = requirementsForJob(job, state.jds, state.taxonomy);
      if (!req.stack.length && !req.seniority && !req.years && !req.domains?.length && !req.english) return [];
      const r = scoreCandidate(c, req);
      return r.score >= JOBS_FOR_YOU_MIN ? [{ job, score: r.score, have: r.have }] : [];
    })
    .sort((a, b) => b.score - a.score || a.job.title.localeCompare(b.job.title))
    .slice(0, limit);
}
