import { describe, expect, it } from 'vitest';
import { inappsProcess, stageConversion } from '../domain/rounds';
import type { InterviewInput } from '../domain/types';
import { createDemoStore } from './store';

const memoryStorage = (): Storage => {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
};

const NOW = '2026-11-16T10:00:00.000Z';
const IV: InterviewInput = { round: 'Phỏng vấn HR', stage: 'interview', at: '2026-11-20T10:00', durationMin: 60, mode: 'online', place: 'https://meet.example.com/x', interviewers: ['u-thu'] };
const CARD = { scores: { technical: 4, communication: 4, problem: 4, culture: 4 }, recommendation: 'yes' as const };

/** One application on job-1, which runs the InApps process. */
function withApp() {
  const store = createDemoStore(memoryStorage(), () => NOW);
  store.setState((s) => ({ applications: [], activities: [], emails: [], jobs: s.jobs.map((j) => (j.id === 'job-1' ? { ...j, ...inappsProcess('vi') } : j)) }));
  const candidate = store.getState().candidates.find((c) => c.email)!;
  const r = store.getState().addToPipeline(candidate.id, 'job-1', { via: 'manual', source: 'Manual', by: 'u-admin' });
  if (!r.ok) throw new Error('expected ok');
  const find = () => store.getState().applications.find((a) => a.id === r.application.id)!;
  return { store, id: r.application.id, find, s: () => store.getState() };
}

describe('rounds tied to the pipeline', () => {
  it('stores the stage on the round and moves the card into that round', () => {
    const { s, id, find } = withApp();
    const iv = s().scheduleInterview(id, { ...IV, round: 'Bài test', stage: 'assessment' }, 'u-admin')!;
    expect(iv.stage).toBe('assessment');
    expect(find().stage).toBe('assessment');
    // A free-text round (no stage) keeps the old behaviour and stores no stage.
    const other = s().scheduleInterview(id, { ...IV, round: 'Coffee chat', stage: undefined }, 'u-admin')!;
    expect('stage' in other).toBe(false);
  });

  it('records a result only once the round ran or has a scorecard, and logs it', () => {
    const { s, id, find } = withApp();
    const iv = s().scheduleInterview(id, IV, 'u-admin')!;
    expect(s().setRoundResult(id, iv.id, 'pass', 'u-admin')).toBe(false);
    expect(s().submitScorecard(id, iv.id, CARD, 'u-thu')).toBe(true);
    expect(s().setRoundResult(id, iv.id, 'pass', 'u-admin', ' strong ')).toBe(true);
    expect(find().interviews![0].result).toEqual({ outcome: 'pass', by: 'u-admin', at: NOW, note: 'strong' });
    expect(s().activities.some((a) => a.type === 'round_result' && a.applicationId === id && /passed/.test(a.detail))).toBe(true);
  });

  it('refuses a result on a cancelled round', () => {
    const { s, id } = withApp();
    const iv = s().scheduleInterview(id, IV, 'u-admin')!;
    s().cancelInterview(id, iv.id, 'u-admin');
    expect(s().setRoundResult(id, iv.id, 'fail', 'u-admin')).toBe(false);
  });

  it('changes a result with a reason: keeps history, logs old → new, leaves the stage alone', () => {
    const { s, id, find } = withApp();
    const iv = s().scheduleInterview(id, IV, 'u-admin')!;
    s().submitScorecard(id, iv.id, CARD, 'u-thu');
    expect(s().setRoundResult(id, iv.id, 'pass', 'u-huy')).toBe(true);
    const stage = find().stage;
    const mails = s().emails.length;
    const rates = () => stageConversion([find()], ['interview']).map(({ pass, fail }) => ({ pass, fail }))[0];
    expect(rates()).toEqual({ pass: 1, fail: 0 });
    // A reason is required.
    expect(s().changeRoundResult(id, iv.id, 'fail', 'u-huy', '   ')).toBe(false);
    // Another Recruiter may not change someone else's result.
    expect(s().changeRoundResult(id, iv.id, 'fail', 'u-linh', 'wrong card')).toBe(false);
    expect(find().interviews![0].result?.outcome).toBe('pass');
    // The recorder may; nothing moves and no email goes out.
    expect(s().changeRoundResult(id, iv.id, 'fail', 'u-huy', ' mixed up candidates ')).toBe(true);
    const after = find().interviews![0];
    expect(after.result).toEqual({ outcome: 'fail', by: 'u-huy', at: NOW, note: 'mixed up candidates' });
    expect(after.resultHistory).toEqual([{ from: 'pass', outcome: 'fail', by: 'u-huy', at: NOW, reason: 'mixed up candidates' }]);
    expect(find().stage).toBe(stage);
    expect(s().emails).toHaveLength(mails);
    const log = s().activities.find((a) => a.type === 'round_result_changed' && a.applicationId === id)!;
    expect(log.detail).toBe('Phỏng vấn HR: passed → failed. Reason: mixed up candidates');
    expect(rates()).toEqual({ pass: 0, fail: 1 });
    // Same outcome again is not a change.
    expect(s().changeRoundResult(id, iv.id, 'fail', 'u-huy', 'again')).toBe(false);
  });

  it('a Lead may clear any result; the pass-rate report then counts no result', () => {
    const { s, id, find } = withApp();
    const iv = s().scheduleInterview(id, IV, 'u-admin')!;
    s().submitScorecard(id, iv.id, CARD, 'u-thu');
    s().setRoundResult(id, iv.id, 'fail', 'u-huy');
    expect(s().changeRoundResult(id, iv.id, undefined, 'u-hoa', 'decided too early')).toBe(true);
    const after = find().interviews![0];
    expect(after.result).toBeUndefined();
    expect(after.resultHistory).toEqual([{ from: 'fail', by: 'u-hoa', at: NOW, reason: 'decided too early' }]);
    expect(s().activities.some((a) => a.type === 'round_result_changed' && /failed → cleared/.test(a.detail))).toBe(true);
    expect(stageConversion([find()], ['interview'])[0]).toMatchObject({ pass: 0, fail: 0 });
    // Nothing left to change.
    expect(s().changeRoundResult(id, iv.id, 'pass', 'u-thu', 'x')).toBe(false);
  });

  it('reschedules in place, keeps the old time and logs old → new', () => {
    const { s, id, find } = withApp();
    const iv = s().scheduleInterview(id, IV, 'u-admin')!;
    const moved = s().rescheduleInterview(id, iv.id, { ...IV, at: '2026-11-21T14:00', place: 'Room 2', interviewers: ['u-thu', 'u-huy'] }, 'u-admin')!;
    expect(moved).toMatchObject({ id: iv.id, at: '2026-11-21T14:00', rescheduledFrom: '2026-11-20T10:00', place: 'Room 2', status: 'scheduled' });
    expect(find().interviews).toHaveLength(1);
    const log = s().activities.find((a) => a.type === 'interview_rescheduled')!;
    expect(log.detail).toMatch(/20\/11\/2026 · 10:00 → .*21\/11\/2026 · 14:00/);
    // Only a scheduled round can be moved.
    s().submitScorecard(id, iv.id, CARD, 'u-thu');
    expect(s().rescheduleInterview(id, iv.id, IV, 'u-admin')).toBeNull();
  });
});

describe('leaving the process cancels the upcoming rounds', () => {
  /** A card with one round already run (past, unscored) and two still ahead. */
  function booked() {
    const ctx = withApp();
    const past = ctx.s().scheduleInterview(ctx.id, { ...IV, at: '2026-11-10T10:00' }, 'u-admin', { advance: false })!;
    const a = ctx.s().scheduleInterview(ctx.id, IV, 'u-admin', { advance: false })!;
    const b = ctx.s().scheduleInterview(ctx.id, { ...IV, round: 'Bài test', stage: 'assessment', at: '2026-11-24T14:00' }, 'u-admin', { advance: false })!;
    return { ...ctx, past, a, b };
  }
  const status = (find: () => { interviews?: { id: string; status: string }[] }, id: string) => find().interviews!.find((i) => i.id === id)!.status;

  it('rejecting cancels every upcoming scheduled round, with an audit entry each', () => {
    const { s, id, find, past, a, b } = booked();
    expect(s().moveStage(id, 'rejected', 'u-admin', undefined, 'Not a fit', { code: 'skills' })).toBe(true);
    expect(status(find, a.id)).toBe('cancelled');
    expect(status(find, b.id)).toBe('cancelled');
    // A round that already took place stays (its scorecards may still come in).
    expect(status(find, past.id)).toBe('scheduled');
    const lines = s().activities.filter((x) => x.type === 'interview_cancelled' && x.applicationId === id).map((x) => x.detail);
    expect(lines).toEqual(['Phỏng vấn HR cancelled (candidate rejected)', 'Bài test cancelled (candidate rejected)']);
  });

  it('withdrawing cancels them too; Hired / other moves do not', () => {
    const w = booked();
    w.s().moveStage(w.id, 'withdrawn', 'u-admin', undefined, 'Took another offer');
    expect(status(w.find, w.a.id)).toBe('cancelled');
    const m = booked();
    m.s().moveStage(m.id, 'offer', 'u-admin');
    expect(status(m.find, m.a.id)).toBe('scheduled');
  });

  it('keeps them when the user unticks the box (cancelUpcoming: false)', () => {
    const { s, id, find, a } = booked();
    s().moveStage(id, 'rejected', 'u-admin', undefined, 'Not a fit', { code: 'skills', cancelUpcoming: false });
    expect(status(find, a.id)).toBe('scheduled');
    expect(s().activities.some((x) => x.type === 'interview_cancelled' && x.applicationId === id)).toBe(false);
  });

  it('automation rejects cancel by default', () => {
    const { s, id, find, a } = booked();
    // Same call an automation rule makes (no cancelUpcoming option).
    s().moveStage(id, 'rejected', 'InTalent Automation', undefined, 'Automation: AI score < 30', { code: 'other', ruleId: 'r1' });
    expect(status(find, a.id)).toBe('cancelled');
  });
});
