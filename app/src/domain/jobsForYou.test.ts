import { describe, expect, it } from 'vitest';
import { buildSeed } from '../data/seed';
import { JOBS_FOR_YOU_MIN, jobsForCandidate } from './jobsForYou';

const seed = buildSeed(undefined, Date.parse('2026-11-16T10:00:00Z'));

describe('jobsForCandidate', () => {
  const c = seed.candidates.find((x) => x.id === seed.users.find((u) => u.candidateId)!.candidateId)!;

  it('suggests only open jobs the candidate has not applied to, best match first, above the floor', () => {
    const applied = new Set(seed.applications.filter((a) => a.candidateId === c.id).map((a) => a.jobId));
    const list = jobsForCandidate(c, seed);
    expect(list.length).toBeGreaterThan(0);
    for (const r of list) {
      expect(r.job.status).toBe('open');
      expect(applied.has(r.job.id)).toBe(false);
      expect(r.score).toBeGreaterThanOrEqual(JOBS_FOR_YOU_MIN);
    }
    expect(list.map((r) => r.score)).toEqual([...list.map((r) => r.score)].sort((a, b) => b - a));
  });

  it('drops a job once the candidate applies to it, and respects the limit', () => {
    const [top] = jobsForCandidate(c, seed);
    const apps = [...seed.applications, { candidateId: c.id, jobId: top.job.id }];
    expect(jobsForCandidate(c, { ...seed, applications: apps }).some((r) => r.job.id === top.job.id)).toBe(false);
    expect(jobsForCandidate(c, seed, 1)).toHaveLength(1);
  });
});
