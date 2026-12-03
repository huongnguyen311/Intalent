import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed, SEED_BASE_TIME } from '../data/seed';
import { INAPPS_DEMO_JOBS } from '../data/seedRounds';
import type { Application, DemoState, Interview } from '../domain/types';
import { INAPPS_ROUNDS_BACKFILL, INAPPS_ROUNDS_FIX_BACKFILL, INAPPS_ROUNDS_HR_BACKFILL } from './backfills';
import { PERSIST_KEY, PERSIST_VERSION } from './persist';
import { createDemoStore } from './store';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(initial));
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

const inDemoJob = (a: Pick<Application, 'jobId'>) => INAPPS_DEMO_JOBS.includes(a.jobId);

/** A save from before the InApps rounds: job-8/9 on the default columns, cards with the old seed's history and rounds. */
function oldSave(): DemoState {
  const s = buildSeed();
  const { backfills: _b, ...rest } = s;
  return {
    ...rest,
    jobs: s.jobs.map((j) => (INAPPS_DEMO_JOBS.includes(j.id) ? { ...j, pipeline: undefined, stageNames: undefined } : j)),
    applications: s.applications.map((a) => {
      if (!inDemoJob(a)) return a;
      const history = a.stage === 'new' ? [a.history[0]] : [a.history[0], a.history[a.history.length - 1]];
      const old: Interview[] | undefined = a.stage === 'interview'
        ? [{ id: `int-${a.id}-1`, round: 'Technical interview', at: '2026-11-20T10:00', durationMin: 60, mode: 'online', place: '', interviewers: ['u-quang'], status: 'scheduled', createdBy: a.addedBy, scorecards: [] }]
        : undefined;
      return { ...a, history, interviews: old };
    }),
    activities: s.activities.filter((x) => !(x.jobId && INAPPS_DEMO_JOBS.includes(x.jobId) && ['round_result', 'interview_rescheduled'].includes(x.type))),
  };
}

const load = (state: DemoState, key = PERSIST_KEY, extra: Record<string, string> = {}) => {
  const storage = memoryStorage({ [key]: JSON.stringify({ version: PERSIST_VERSION, state }), ...extra });
  return { store: createDemoStore(storage), storage };
};
const rounds = (s: DemoState) => s.applications.filter(inDemoJob).flatMap((a) => a.interviews ?? []).filter((i) => i.stage);

describe('InApps rounds backfill', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(SEED_BASE_TIME); });
  afterEach(() => { vi.useRealTimers(); });

  it('gives an old save the InApps process and its seeded rounds, once', () => {
    const { store, storage } = load(oldSave());
    const s = store.getState();
    const job8 = s.jobs.find((j) => j.id === 'job-8')!;
    expect(job8.stageNames?.interview).toBe('Phỏng vấn HR');
    expect(job8.pipeline).toContain('assessment');
    const offer = s.applications.find((a) => inDemoJob(a) && a.stage === 'offer')!;
    expect(offer.interviews?.map((i) => i.result?.outcome)).toEqual(['pass', 'pass', 'pass']);
    expect(offer.history.map((h) => h.stage)).toEqual(['new', 'screening', 'interview', 'assessment', 'final_interview', 'offer']);
    expect(s.applications.some((a) => a.interviews?.some((i) => i.rescheduledFrom))).toBe(true);
    // The old seed's "Technical interview" rounds are replaced, not kept beside the new ones.
    expect(s.applications.filter(inDemoJob).flatMap((a) => a.interviews ?? []).some((i) => i.round === 'Technical interview')).toBe(false);
    expect(s.backfills).toContain(INAPPS_ROUNDS_BACKFILL);

    // Persisted with the marker; loading it again changes nothing and adds no duplicates.
    store.setState({ ui: { ...store.getState().ui } });
    const saved = JSON.parse(storage.getItem(PERSIST_KEY)!).state as DemoState;
    expect(saved.backfills).toContain(INAPPS_ROUNDS_BACKFILL);
    const again = load(saved).store.getState();
    expect(rounds(again)).toHaveLength(rounds(s).length);
    expect(again.activities.filter((x) => x.type === 'round_result')).toHaveLength(s.activities.filter((x) => x.type === 'round_result').length);
  });

  it('leaves a job whose columns the user changed alone', () => {
    const save = oldSave();
    save.jobs = save.jobs.map((j) => (j.id === 'job-8' ? { ...j, stageNames: { screening: 'CV check' } } : j));
    const s = load(save).store.getState();
    expect(s.jobs.find((j) => j.id === 'job-8')!.stageNames).toEqual({ screening: 'CV check' });
    expect(s.applications.filter((a) => a.jobId === 'job-8').some((a) => a.interviews?.some((i) => i.stage))).toBe(false);
    // The other demo job was untouched, so it still gets the process.
    expect(s.jobs.find((j) => j.id === 'job-9')!.stageNames?.interview).toBe('Phỏng vấn HR');
  });

  it('never overwrites a card the user worked on', () => {
    const save = oldSave();
    const mine = save.applications.find((a) => inDemoJob(a) && a.stage === 'interview')!;
    const own: Interview = { ...mine.interviews![0], id: 'int-user-made', round: 'My round' };
    const moved = save.applications.find((a) => inDemoJob(a) && a.stage === 'new')!;
    save.applications = save.applications.map((a) => {
      if (a.id === mine.id) return { ...a, interviews: [...a.interviews!, own] };
      // Rejected straight from New by the user: same shape as a seeded pair, but not the seed's stage.
      if (a.id === moved.id) return { ...a, stage: 'rejected', history: [...a.history, { stage: 'rejected', at: a.addedAt, by: 'u-admin' }] };
      return a;
    });
    const s = load(save).store.getState();
    expect(s.applications.find((a) => a.id === mine.id)!.interviews!.map((i) => i.id)).toEqual([mine.interviews![0].id, 'int-user-made']);
    const rej = s.applications.find((a) => a.id === moved.id)!;
    expect(rej.history.map((h) => h.stage)).toEqual(['new', 'rejected']);
    expect(rej.interviews).toBeUndefined();
  });

  it('does not run in another workspace', () => {
    const save = oldSave();
    const s = load(save, `${PERSIST_KEY}:ws-2`, {
      'intalent-active-ws': 'ws-2',
      'intalent-workspaces': JSON.stringify([{ id: 'ws-2', name: 'Other', slug: 'other', createdAt: '2026-11-20T00:00:00.000Z' }]),
    }).store.getState();
    expect(s.jobs.find((j) => j.id === 'job-8')!.stageNames).toBeUndefined();
    expect(s.backfills).toBeUndefined();
  });
});

describe('InApps rounds fix (second backfill)', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(SEED_BASE_TIME); });
  afterEach(() => { vi.useRealTimers(); });

  /** A save made by the first backfill: the old AI-screening card, clock-made times on a weekend, an unfitting candidate. */
  function firstBackfillSave(): DemoState {
    const s = buildSeed();
    const offRole = s.candidates.find((c) => /marketer/i.test(c.title) && !s.applications.some((a) => a.candidateId === c.id))!;
    return {
      ...s,
      backfills: [INAPPS_ROUNDS_BACKFILL],
      applications: s.applications.map((a) => {
        if (a.id === 'app-demo-09') return { ...a, stage: 'ai_screening', history: [a.history[0], { ...a.history[1], stage: 'ai_screening' }] };
        if (a.id === 'app-demo-11') return { ...a, candidateId: offRole.id };
        if (a.id === 'app-demo-12') {
          // The first backfill left this card in Phỏng vấn HR (HR round without result, test booked); today's seed moves it on.
          const old = a.stage === 'assessment'
            ? { stage: 'interview' as const, history: a.history.slice(0, 3), stageEnteredAt: a.history[2].at, interviews: a.interviews!.map((i) => (i.stage === 'interview' ? { ...i, result: undefined } : i)) }
            : {};
          const b = { ...a, ...old };
          return { ...b, interviews: b.interviews!.map((i) => ({ ...i, at: '2026-12-05T13:00' })) };
        }
        return a;
      }),
    };
  }

  it('re-applies the corrected demo to cards still exactly as the first backfill left them', () => {
    const s = load(firstBackfillSave()).store.getState();
    expect(s.backfills).toContain(INAPPS_ROUNDS_FIX_BACKFILL);
    const app = (id: string) => s.applications.find((a) => a.id === id)!;
    expect(app('app-demo-09').stage).toBe('screening');
    expect(app('app-demo-09').history.map((h) => h.stage)).toEqual(['new', 'screening']);
    expect(s.candidates.find((c) => c.id === app('app-demo-11').candidateId)!.title).toMatch(/back|node|full/i);
    expect(app('app-demo-12').interviews!.every((i) => ![0, 6].includes(new Date(i.at).getDay()))).toBe(true);
  });

  it('never touches a card the user worked on, or a job whose columns were changed', () => {
    const save = firstBackfillSave();
    save.applications = save.applications.map((a) => (a.id === 'app-demo-12' ? { ...a, comments: [{ by: 'u-admin', at: a.addedAt, text: 'Call back Monday' }] } : a));
    save.jobs = save.jobs.map((j) => (j.id === 'job-8' ? { ...j, stageNames: { ...j.stageNames, screening: 'CV check' } } : j));
    const before = save.applications;
    const s = load(save).store.getState();
    const same = (id: string) => expect(s.applications.find((a) => a.id === id)).toEqual(before.find((a) => a.id === id));
    same('app-demo-12');
    for (const a of before.filter((x) => x.jobId === 'job-8')) same(a.id);
    // The untouched job-9 cards still get the fix.
    expect(s.applications.find((a) => a.id === 'app-demo-09')!.stage).toBe('screening');
  });
});

describe('InApps HR-round fix (third backfill)', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(SEED_BASE_TIME); });
  afterEach(() => { vi.useRealTimers(); });

  /**
   * A save made by the second backfill: the HR-interview cards that today's seed shows as "passed HR, in the test
   * column" and "waiting for the HR result" both sit in Phỏng vấn HR with a done HR round without result and the test
   * round already booked (the old demo).
   */
  function secondBackfillSave(): { save: DemoState; passed: string[]; waiting: string } {
    const s = buildSeed();
    const demoApps = s.applications.filter(inDemoJob);
    const passed = demoApps.filter((a) => a.stage === 'assessment').map((a) => a.id);
    const waiting = demoApps.find((a) => a.stage === 'interview' && a.interviews?.some((i) => i.status === 'done' && !i.result))!.id;
    const save: DemoState = {
      ...s,
      backfills: [INAPPS_ROUNDS_BACKFILL, INAPPS_ROUNDS_FIX_BACKFILL],
      applications: s.applications.map((a) => {
        if (passed.includes(a.id)) {
          const history = a.history.slice(0, 3);
          const interviews = a.interviews!.map((i) => (i.stage === 'interview' ? { ...i, result: undefined } : i));
          return { ...a, stage: 'interview', history, stageEnteredAt: history[2].at, interviews };
        }
        if (a.id === waiting) {
          const test: Interview = {
            id: `int-${a.id}-r2`, round: 'Bài test / PV kỹ thuật', stage: 'assessment', at: '2026-12-08T14:00', durationMin: 90, mode: 'online',
            place: 'https://meet.example.com/intalent', interviewers: ['u-quang', 'u-nam'], status: 'scheduled', createdBy: a.addedBy, scorecards: [],
          };
          return { ...a, interviews: [...a.interviews!, test] };
        }
        return a;
      }),
    };
    return { save, passed, waiting };
  }

  it('moves stale "HR done, test booked" cards on (Đạt + test column) and keeps one fresh waiting card with nothing booked', () => {
    const { save, passed, waiting } = secondBackfillSave();
    expect(passed.length).toBeGreaterThan(0);
    const s = load(save).store.getState();
    expect(s.backfills).toContain(INAPPS_ROUNDS_HR_BACKFILL);
    const app = (id: string) => s.applications.find((a) => a.id === id)!;
    for (const id of passed) {
      expect(app(id).stage).toBe('assessment');
      expect(app(id).history.map((h) => h.stage)).toEqual(['new', 'screening', 'interview', 'assessment']);
      expect(app(id).interviews!.find((i) => i.stage === 'interview')!.result?.outcome).toBe('pass');
    }
    expect(app(waiting).stage).toBe('interview');
    expect(app(waiting).interviews!.some((i) => i.status === 'scheduled')).toBe(false);
    // The booked test round's invitation goes with it.
    expect(s.emails.some((e) => e.interviewId === `int-${waiting}-r2`)).toBe(false);
  });

  it('leaves a stale card the user worked on alone', () => {
    const { save, passed } = secondBackfillSave();
    save.applications = save.applications.map((a) => (a.id === passed[0] ? { ...a, comments: [{ by: 'u-admin', at: a.addedAt, text: 'Chờ HR chốt' }] } : a));
    const before = save.applications.find((a) => a.id === passed[0]);
    const s = load(save).store.getState();
    expect(s.applications.find((a) => a.id === passed[0])).toEqual(before);
  });
});

describe('backfills on a save of today\'s seed', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(SEED_BASE_TIME); });
  afterEach(() => { vi.useRealTimers(); });

  it('change none of the demo cards (rebuilding the demo\'s own output gives the same cards)', () => {
    const seed = buildSeed();
    const { backfills: _b, ...save } = seed;
    const s = load(save as DemoState).store.getState();
    expect(s.backfills).toContain(INAPPS_ROUNDS_HR_BACKFILL);
    const view = (st: DemoState) => st.applications.filter(inDemoJob).map((a) => [a.id, a.stage, a.history, a.interviews]);
    expect(view(s)).toEqual(view(seed));
  });
});
