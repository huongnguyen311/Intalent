import { describe, expect, it } from 'vitest';
import { daysInStage } from '../domain/pipeline';
import { forwardOrder, passRateReport } from '../domain/rounds';
import type { DemoState } from '../domain/types';
import { buildSeed, mulberry32 } from './seed';
import { INAPPS_DEMO_JOBS, workday } from './seedRounds';

/** Thu 03/12/2026 10:13 local-ish, a Saturday afternoon, and a late Monday evening. */
const TIMES = [Date.parse('2026-12-03T04:13:00Z'), Date.parse('2026-12-05T08:00:00Z'), Date.parse('2026-12-07T14:30:00Z')];
const seedAt = (t: number) => buildSeed(mulberry32(20261116), t);
const demo = (s: DemoState) => s.applications.filter((a) => INAPPS_DEMO_JOBS.includes(a.jobId));
const startOf = (at: string) => new Date(at).getTime();
const isWeekend = (ms: number) => [0, 6].includes(new Date(ms).getDay());

describe('InApps demo rounds (job-8 / job-9)', () => {
  it('times hang off the start of today: the same day gives the same times', () => {
    const t = TIMES[0];
    const a = seedAt(t);
    const b = seedAt(t + 5 * 3_600_000 + 17 * 60_000);
    const view = (s: DemoState) => demo(s).map((x) => [x.id, x.addedAt, x.stageEnteredAt, x.history.map((h) => h.at), (x.interviews ?? []).map((i) => [i.at, i.result?.at, i.scorecards.map((c) => c.at)])]);
    expect(view(b)).toEqual(view(a));
  });

  it('working days skip weekends', () => {
    // Thu 03/12/2026: +1 = Fri, +2 = Mon, -4 = Fri 27/11.
    const t = TIMES[0];
    expect(workday(t, 1).getDate()).toBe(4);
    expect(workday(t, 2).getDate()).toBe(7);
    expect(workday(t, -4).getDate()).toBe(27);
    // On a Saturday, day 0 is the Friday before.
    expect(workday(TIMES[1], 0).getDay()).toBe(5);
  });

  for (const now of TIMES) {
    it(`rounds are realistic (${new Date(now).toISOString()})`, () => {
      const s = seedAt(now);
      for (const a of demo(s)) {
        for (const iv of a.interviews ?? []) {
          const start = startOf(iv.at);
          const end = start + iv.durationMin * 60_000;
          expect(isWeekend(start), `${iv.id} on a weekend`).toBe(false);
          if (iv.status === 'done') {
            expect(end, `${iv.id} done before it ended`).toBeLessThan(now);
            for (const c of iv.scorecards) expect(Date.parse(c.at), `${iv.id} scorecard before the round ended`).toBeGreaterThan(end);
          }
          if (iv.result) {
            expect(Date.parse(iv.result.at)).toBeGreaterThan(end);
            expect(Date.parse(iv.result.at)).toBeLessThan(now);
          }
          if (iv.status === 'scheduled') expect(start, `${iv.id} should be upcoming`).toBeGreaterThan(now);
        }
        // Every stage passed is in the history, in order, and entered after the previous one.
        const stages = a.history.map((h) => h.stage);
        if (stages.includes('assessment')) expect(stages.slice(0, 3)).toEqual(['new', 'screening', 'assessment']);
        if (stages.includes('interview')) expect(stages.slice(0, 4)).toEqual(['new', 'screening', 'assessment', 'interview']);
        const times = a.history.map((h) => Date.parse(h.at));
        expect([...times].sort((x, y) => x - y)).toEqual(times);
        expect(a.stageEnteredAt).toBe(a.history[a.history.length - 1].at);
        expect(a.addedAt).toBe(a.history[0].at);
        // A round runs while the card is in its column (after entering it).
        for (const iv of a.interviews ?? []) {
          const entered = a.history.find((h) => h.stage === iv.stage);
          if (entered) expect(startOf(iv.at)).toBeGreaterThan(Date.parse(entered.at));
        }
        expect(daysInStage(a, now), `${a.id} days in stage`).toBeGreaterThan(0);
      }
    });

    it(`no interviewer is double-booked and no interview is on a weekend, anywhere in the seed (${new Date(now).toISOString()})`, () => {
      const s = seedAt(now);
      const slots = s.applications.flatMap((a) => (a.interviews ?? []).filter((iv) => iv.status !== 'cancelled').flatMap((iv) =>
        iv.interviewers.map((who) => ({ who, id: iv.id, start: startOf(iv.at), end: startOf(iv.at) + iv.durationMin * 60_000 }))));
      const clashes = slots.filter((x, i) => slots.some((y, j) => j > i && x.who === y.who && x.start < y.end && y.start < x.end));
      expect(clashes).toEqual([]);
      expect(slots.filter((x) => isWeekend(x.start)).map((x) => x.id)).toEqual([]);
    });
  }

  for (const now of TIMES) {
    it(`every card's rounds agree with its column, across the whole seed (${new Date(now).toISOString()})`, () => {
      const s = seedAt(now);
      for (const a of s.applications) {
        const job = s.jobs.find((j) => j.id === a.jobId);
        if (!job) continue;
        const order = forwardOrder(job, s.applications.filter((x) => x.jobId === job.id));
        const at = order.indexOf(a.stage);
        if (at < 0) continue; // Rejected / Withdrawn sit outside the flow.
        for (const iv of a.interviews ?? []) {
          const i = iv.stage ? order.indexOf(iv.stage) : -1;
          if (i < 0) continue;
          // Never a round booked for a later column than the card is in (its earlier round would still be undecided).
          if (iv.status === 'scheduled') expect(i, `${a.id} has ${iv.id} (${iv.stage}) booked while in ${a.stage}`).toBeLessThanOrEqual(at);
          // A round of a column the card has left was decided.
          if (iv.status === 'done' && i < at) expect(iv.result, `${a.id}: ${iv.id} (${iv.stage}) done without a result while in ${a.stage}`).toBeDefined();
        }
      }
    });
  }

  it('exactly one Assessment card waits for its result: a recent, scored test and nothing later booked', () => {
    const now = TIMES[0];
    const s = seedAt(now);
    const waiting = demo(s).filter((a) => a.stage === 'assessment' && (a.interviews ?? []).some((iv) => iv.stage === 'assessment' && iv.status === 'done' && !iv.result));
    expect(waiting).toHaveLength(1);
    const [card] = waiting;
    expect(card.interviews!.filter((iv) => iv.status === 'scheduled')).toEqual([]);
    expect(card.interviews![0].scorecards.length).toBeGreaterThan(0);
    // Entered Assessment a couple of working days ago, not a week.
    expect(daysInStage(card, now)).toBeLessThanOrEqual(3);
    // The card that passed its test moved on: Đạt recorded, in Technical Interview with the move in its history.
    const passed = demo(s).filter((a) => a.stage === 'interview');
    expect(passed.length).toBeGreaterThan(0);
    for (const a of passed) {
      expect(a.interviews!.find((iv) => iv.stage === 'assessment')!.result?.outcome).toBe('pass');
      expect(a.history.map((h) => h.stage)).toEqual(['new', 'screening', 'assessment', 'interview']);
    }
  });

  it('a hire takes weeks, not hours', () => {
    const s = seedAt(TIMES[0]);
    for (const a of demo(s).filter((x) => x.stage === 'hired')) {
      expect(Date.parse(a.stageEnteredAt) - Date.parse(a.addedAt)).toBeGreaterThan(10 * 86_400_000);
    }
  });

  it('applicants are frontend / backend developers', () => {
    const s = seedAt(TIMES[0]);
    const title = (id: string) => s.candidates.find((c) => c.id === id)!.title;
    for (const a of demo(s)) {
      expect(title(a.candidateId), a.id).toMatch(a.jobId === 'job-8' ? /front|full.?stack|web|react/i : /back|node|full.?stack/i);
    }
    // One candidate per card, never twice on the same job.
    const ids = demo(s).map((a) => `${a.jobId}:${a.candidateId}`);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('no seeded card uses AI Screening or Withdrawn, so no ghost column or pass-rate row', () => {
    const s = seedAt(TIMES[0]);
    const off: string[] = ['ai_screening', 'withdrawn'];
    expect(s.applications.some((a) => off.includes(a.stage) || a.history.some((h) => off.includes(h.stage)))).toBe(false);
    expect(passRateReport(s.applications, s.jobs, 'job-9').map((r) => r.stage as string)).not.toContain('ai_screening');
  });

  it('activities and emails of a card follow its new timeline', () => {
    const s = seedAt(TIMES[0]);
    for (const a of demo(s)) {
      const added = s.activities.find((x) => x.applicationId === a.id && x.type === 'added_to_pipeline');
      if (added) expect(added.at).toBe(a.addedAt);
      for (const x of s.activities.filter((y) => y.applicationId === a.id)) expect(x.candidateId).toBe(a.candidateId);
      for (const e of s.emails.filter((y) => y.applicationId === a.id)) expect(e.candidateId).toBe(a.candidateId);
    }
  });
});
