import { describe, expect, it } from 'vitest';
import { activeApplicationsByCandidate, addedPresetRange, addedRangeBounds, bestAiScores, filterCandidates, isDay, levelledTitle, matchingAddedPreset, poolStateFromParams, poolStateToParams, type PoolState } from './filters';
import type { Application, Candidate } from './types';

const make = (o: Partial<Candidate> & { id: string; name: string }): Candidate => ({
  title: '', email: '', phone: '', seniority: 'Mid', english: 'Advanced', skills: [], domains: [], tags: [],
  groups: [], cvOwner: 'u-thu', source: 'Manual', inTalentPool: true, createdAt: '2026-01-01T00:00:00.000Z', cv: '',
  ...o,
});

const A = make({ id: 'a', name: 'An Nguyen', email: 'an@example.com', title: 'Frontend Engineer', seniority: 'Senior', skills: ['React', 'TypeScript'], createdAt: '2026-03-01T00:00:00.000Z', tags: ['vip'] });
const B = make({ id: 'b', name: 'Binh Tran', email: 'binh@example.com', title: 'Data Analyst', seniority: 'Junior', skills: ['SQL'], english: 'Basic', cvOwner: 'u-huy', createdAt: '2026-02-01T00:00:00.000Z' });
const C = make({ id: 'c', name: 'Chi Le', email: 'chi@example.com', title: 'Backend Engineer', seniority: 'Senior', skills: ['Node.js'], createdAt: '2026-04-01T00:00:00.000Z', tags: ['vip', 'remote'] });
const ALL = [A, B, C];
const ids = (l: Candidate[]) => l.map((c) => c.id);

describe('filterCandidates', () => {
  it('filters by seniority and stack', () => {
    expect(ids(filterCandidates(ALL, { seniorities: ['Senior'] }, 'name'))).toEqual(['a', 'c']);
    expect(ids(filterCandidates(ALL, { seniorities: ['Senior'], stack: 'react' }, 'name'))).toEqual(['a']);
  });

  it('several seniorities match any of them', () => {
    expect(ids(filterCandidates(ALL, { seniorities: ['Senior', 'Junior'] }, 'name'))).toEqual(['a', 'b', 'c']);
  });

  it('comma-separated stack needs every term', () => {
    expect(ids(filterCandidates(ALL, { stack: 'react, typescript' }, 'name'))).toEqual(['a']);
    expect(ids(filterCandidates(ALL, { stack: 'react, sql' }, 'name'))).toEqual([]);
  });

  it('text search also matches phone digits and skills', () => {
    const P = make({ id: 'p', name: 'Phuong', phone: '+84 912 345 678', skills: ['Golang'] });
    expect(ids(filterCandidates([...ALL, P], { text: '0912345' }, 'name'))).toEqual([]);
    expect(ids(filterCandidates([...ALL, P], { text: '912 345' }, 'name'))).toEqual(['p']);
    expect(ids(filterCandidates([...ALL, P], { text: 'golang' }, 'name'))).toEqual(['p']);
    expect(ids(filterCandidates([...ALL, P], { text: 'sql' }, 'name'))).toEqual(['b']);
  });

  it('filters by open to work, location, domain and pipeline status', () => {
    const X = make({ id: 'x', name: 'Xuan', openToWork: true, location: 'Ha Noi', domains: ['Fintech'] });
    const all = [...ALL, X];
    expect(ids(filterCandidates(all, { openToWork: true }, 'name'))).toEqual(['x']);
    expect(ids(filterCandidates(all, { openToWork: false }, 'name'))).toEqual(['a', 'b', 'c']);
    expect(ids(filterCandidates(all, { location: 'Ha Noi' }, 'name'))).toEqual(['x']);
    expect(ids(filterCandidates(all, { domain: 'Fintech' }, 'name'))).toEqual(['x']);
    const active = new Set(['b']);
    expect(ids(filterCandidates(all, { inPipeline: true }, 'name', new Date(), active))).toEqual(['b']);
    expect(ids(filterCandidates(all, { inPipeline: false }, 'name', new Date(), active))).toEqual(['a', 'c', 'x']);
  });

  it('sorts by last CV update', () => {
    const U = make({ id: 'u', name: 'Uyen', createdAt: '2025-01-01T00:00:00.000Z', cvVersions: [{ id: 'v', fileName: 'cv.pdf', at: '2026-10-01T00:00:00.000Z', by: 'u' }] });
    expect(ids(filterCandidates([...ALL, U], {}, 'updated'))).toEqual(['u', 'c', 'a', 'b']);
  });

  it('text search matches name, email, title', () => {
    expect(ids(filterCandidates(ALL, { text: 'binh' }, 'name'))).toEqual(['b']);
    expect(ids(filterCandidates(ALL, { text: 'chi@EXAMPLE' }, 'name'))).toEqual(['c']);
    expect(ids(filterCandidates(ALL, { text: 'engineer' }, 'name'))).toEqual(['a', 'c']);
  });

  it('filters by english, owner and tags (all tags must match)', () => {
    expect(ids(filterCandidates(ALL, { english: 'Basic' }, 'name'))).toEqual(['b']);
    expect(ids(filterCandidates(ALL, { owner: 'u-huy' }, 'name'))).toEqual(['b']);
    expect(ids(filterCandidates(ALL, { tags: ['vip', 'remote'] }, 'name'))).toEqual(['c']);
  });

  it('sorts newest first, by name, or by seniority (high to low)', () => {
    expect(ids(filterCandidates(ALL, {}, 'newest'))).toEqual(['c', 'a', 'b']);
    expect(ids(filterCandidates(ALL, {}, 'name'))).toEqual(['a', 'b', 'c']);
    expect(ids(filterCandidates(ALL, {}, 'seniority'))).toEqual(['a', 'c', 'b']);
  });

  it('sorts by best AI score (latest run per application), unscored last by newest', () => {
    const ev = (score: number, noCriteria = false) => ({ id: 'e', score, breakdown: [], strengths: [], gaps: [], questions: [], model: 'intalent-match-v1' as const, at: '2026-11-01', noCriteria });
    const app = (candidateId: string, evals: ReturnType<typeof ev>[]) => ({ id: `x-${candidateId}-${evals.length}`, candidateId, jobId: 'j', stage: 'new', addedAt: '2026-11-01', aiEvaluations: evals } as unknown as Application);
    const scores = bestAiScores([app('b', [ev(90), ev(60)]), app('b', [ev(70)]), app('a', [ev(99, true)]), app('c', [ev(65)])]);
    expect(scores.get('b')).toBe(70);
    expect(scores.has('a')).toBe(false);
    expect(ids(filterCandidates(ALL, {}, 'aiScore', new Date(), new Set(), scores))).toEqual(['b', 'c', 'a']);
  });

  it('gap keeps only candidates with that CV-quality gap', () => {
    const noEmail = make({ id: 'd', name: 'Dung', createdAt: '2026-11-20T00:00:00.000Z' });
    expect(ids(filterCandidates([...ALL, noEmail], { gap: 'email' }, 'name', new Date('2026-11-25')))).toEqual(['d']);
  });

  it('since keeps candidates created within the period', () => {
    const recent = make({ id: 'r', name: 'Rin', email: 'r@x', createdAt: '2026-11-20T00:00:00.000Z' });
    expect(ids(filterCandidates([...ALL, recent], { since: '3m' }, 'name', new Date('2026-11-25')))).toEqual(['r']);
  });
});

describe('activeApplicationsByCandidate', () => {
  it('keeps only in-progress applications, newest first', () => {
    const app = (id: string, candidateId: string, stage: string, addedAt: string) =>
      ({ id, candidateId, jobId: 'j', stage, addedAt } as unknown as Application);
    const m = activeApplicationsByCandidate([
      app('1', 'a', 'screening', '2026-01-01'),
      app('2', 'a', 'interview', '2026-02-01'),
      app('3', 'b', 'hired', '2026-02-01'),
      app('4', 'c', 'rejected', '2026-02-01'),
    ]);
    expect([...m.keys()]).toEqual(['a']);
    expect(m.get('a')!.map((x) => x.id)).toEqual(['2', '1']);
  });
});

describe('pool URL state', () => {
  it('round-trips filters, sort and page and keeps foreign params', () => {
    const state: PoolState = {
      q: { text: 'an', seniorities: ['Senior', 'Lead'], stack: 'react, node', tags: ['vip'], openToWork: true, inPipeline: false, location: 'Ha Noi', domain: 'Fintech', gap: 'email', since: '3m' },
      sort: 'updated',
      page: 3,
    };
    const p = poolStateToParams(state, new URLSearchParams('fixture=mockup&page=9'));
    expect(p.get('fixture')).toBe('mockup');
    expect(poolStateFromParams(p)).toEqual(state);
  });

  it('defaults and ignores bad values', () => {
    expect(poolStateFromParams(new URLSearchParams('sort=bogus&page=-2&gap=foo&since=3m&open=x'))).toEqual({ q: {}, sort: 'newest', page: 1 });
    expect(poolStateToParams({ q: {}, sort: 'newest', page: 1 }).toString()).toBe('');
  });
});

describe('levelledTitle', () => {
  it('prefixes the level only when the title does not already name it', () => {
    expect(levelledTitle('Senior', 'Frontend Engineer')).toBe('Senior Frontend Engineer');
    expect(levelledTitle('Senior', 'Senior Frontend Engineer')).toBe('Senior Frontend Engineer');
    expect(levelledTitle('senior', 'Senior Frontend Engineer')).toBe('Senior Frontend Engineer');
    expect(levelledTitle('Middle', 'Mid Backend Developer')).toBe('Mid Backend Developer');
    expect(levelledTitle('Lead', 'Leader of QA')).toBe('Lead Leader of QA');
    expect(levelledTitle('', 'QA Engineer')).toBe('QA Engineer');
  });
});

describe('added-to-pool date range', () => {
  // Local-time instants, so the tests hold in any timezone.
  const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
  const N1 = make({ id: 'n1', name: 'Nov First', createdAt: at(2026, 11, 1, 0, 0) });
  const N30 = make({ id: 'n30', name: 'Nov Last', createdAt: at(2026, 11, 30, 23, 59) });
  const O31 = make({ id: 'o31', name: 'Oct Last', createdAt: at(2026, 10, 31, 23, 59) });
  const D1 = make({ id: 'd1', name: 'Dec First', createdAt: at(2026, 12, 1, 0, 0) });
  const N15 = make({ id: 'n15', name: 'Nov Mid', createdAt: at(2026, 11, 15, 12) });
  const POOL = [O31, N1, N15, N30, D1];

  it('includes both end days and nothing outside them (01/11-30/11)', () => {
    const got = filterCandidates(POOL, { addedFrom: '2026-11-01', addedTo: '2026-11-30' }, 'oldest');
    expect(ids(got)).toEqual(['n1', 'n15', 'n30']);
    expect(got).toHaveLength(POOL.filter((c) => c.createdAt >= at(2026, 11, 1) && c.createdAt < at(2026, 12, 1)).length);
  });

  it('supports open ends and swapped ends', () => {
    expect(ids(filterCandidates(POOL, { addedFrom: '2026-11-30' }, 'oldest'))).toEqual(['n30', 'd1']);
    expect(ids(filterCandidates(POOL, { addedTo: '2026-11-01' }, 'oldest'))).toEqual(['o31', 'n1']);
    expect(ids(filterCandidates(POOL, { addedFrom: '2026-11-30', addedTo: '2026-11-15' }, 'oldest'))).toEqual(['n15', 'n30']);
  });

  it('sorts by date added, newest or oldest first', () => {
    expect(ids(filterCandidates(POOL, {}, 'newest'))).toEqual(['d1', 'n30', 'n15', 'n1', 'o31']);
    expect(ids(filterCandidates(POOL, {}, 'oldest'))).toEqual(['o31', 'n1', 'n15', 'n30', 'd1']);
  });

  it('computes presets from a fixed now (week from Monday, month to date, all of last month)', () => {
    const now = new Date(2026, 11, 3, 15, 0); // Thursday 3 Dec 2026
    expect(addedPresetRange('week', now)).toEqual({ from: '2026-11-30', to: '2026-12-03' });
    expect(addedPresetRange('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-03' });
    expect(addedPresetRange('lastMonth', now)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    // A Sunday still belongs to the week that started on Monday; January's last month is December.
    expect(addedPresetRange('week', new Date(2026, 11, 6, 9))).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(addedPresetRange('lastMonth', new Date(2027, 0, 10))).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(matchingAddedPreset('2026-11-01', '2026-11-30', now)).toBe('lastMonth');
    expect(matchingAddedPreset('2026-11-02', '2026-11-30', now)).toBeUndefined();
  });

  it('bounds are local days, inclusive', () => {
    const { from, until } = addedRangeBounds('2026-11-01', '2026-11-30');
    expect(from).toBe(new Date(2026, 10, 1).getTime());
    expect(until).toBe(new Date(2026, 11, 1).getTime() - 1);
    expect(addedRangeBounds(undefined, undefined)).toEqual({ from: -Infinity, until: Infinity });
  });

  it('round-trips from/to and the oldest sort through the URL, dropping invalid days', () => {
    const state: PoolState = { q: { addedFrom: '2026-11-01', addedTo: '2026-11-30' }, sort: 'oldest', page: 2 };
    const p = poolStateToParams(state);
    expect(p.get('from')).toBe('2026-11-01');
    expect(p.get('to')).toBe('2026-11-30');
    expect(poolStateFromParams(p)).toEqual(state);
    expect(poolStateFromParams(new URLSearchParams('from=2026-02-30&to=nov'))).toEqual({ q: {}, sort: 'newest', page: 1 });
    expect(isDay('2026-02-28')).toBe(true);
    expect(isDay('2026-2-28')).toBe(false);
  });

  it('puts a reversed range in order, in the parsed state and in the URL it writes', () => {
    const parsed = poolStateFromParams(new URLSearchParams('from=2026-11-30&to=2026-11-01'));
    expect(parsed.q).toEqual({ addedFrom: '2026-11-01', addedTo: '2026-11-30' });
    const p = poolStateToParams({ q: { addedFrom: '2026-11-30', addedTo: '2026-11-01' }, sort: 'newest', page: 1 });
    expect([p.get('from'), p.get('to')]).toEqual(['2026-11-01', '2026-11-30']);
  });
});
