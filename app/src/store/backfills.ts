import { INAPPS_DEMO_JOBS, withInappsRounds } from '../data/seedRounds';
import { DEFAULT_PIPELINE } from '../domain/pipelineConfig';
import { inappsProcess, usesInappsProcess } from '../domain/rounds';
import type { Application, DemoState, Job, Stage } from '../domain/types';

/*
 * One-time, non-destructive backfills of demo data added after a browser saved its state. The persist version is
 * not bumped for these (that would reset everything); each runs once per save and records its id in `backfills`.
 * Only the demo workspace runs them (see persistOptions); every rule leaves anything the user changed alone.
 */
export const INAPPS_ROUNDS_BACKFILL = 'inapps-rounds-2026-12';
/** Re-applies the corrected InApps demo to cards that still match the first backfill's output exactly. */
export const INAPPS_ROUNDS_FIX_BACKFILL = 'inapps-rounds-2026-12b';
/** Fixes the HR-interview cards the earlier backfills left with an unresulted HR round and the test round already booked. */
export const INAPPS_ROUNDS_HR_BACKFILL = 'inapps-rounds-2026-12c';

const sameList = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The job still has the columns and names it was seeded with: never customised, so the InApps process may go on. */
function untouchedJob(j: Job): boolean {
  const names = Object.values(j.stageNames ?? {}).filter((v) => v?.trim());
  return names.length === 0 && (j.pipeline === undefined || sameList(j.pipeline, DEFAULT_PIPELINE));
}

/** A save's old AI-screening card is already in Screening here (removeAiScreening runs on load before the backfills). */
const seedStageOk = (stage: Stage, seedStage: Stage | undefined) => stage === seedStage;
const esc = (id: string) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The card holds only what the old seed gave it: it sits in the stage the seed puts it in, its interviews (if any) are
 * seed-made (id `int-<app id>-<n>`) with no round stage, result or reschedule, and its history is the seed's
 * "added" (+ "moved to current stage") pair. A card the user moved, scheduled or rated fails at least one of these.
 */
function untouchedApp(a: Application, seedStage: Stage | undefined): boolean {
  if (!seedStageOk(a.stage, seedStage)) return false;
  const seedId = new RegExp(`^int-${esc(a.id)}-\\d+$`);
  const ivs = a.interviews ?? [];
  const seedRounds = ivs.every((i) => seedId.test(i.id) && !i.stage && !i.result && !i.resultHistory?.length && !i.rescheduledFrom);
  const last = a.history[a.history.length - 1];
  return seedRounds && a.history.length >= 1 && a.history.length <= 2 && last?.stage === a.stage;
}

/**
 * The card is exactly what the first InApps backfill (or the seed of that time) made of it: seed stage, only its
 * generated rounds (`int-<app id>-r<n>`, scorecards from the round's panel with the seed's notes, results by the seed's
 * HR, never changed), a history of plain seed moves (no notes or rules), no comments or ratings, and no user activity on
 * it (moves, result changes, cancellations). Anything the user did to the card fails at least one of these.
 */
/** Who recorded the seeded round results: the recruiter then (Huy) and now (Tiên). */
const SEED_HR = ['u-huy', 'u-tien'];
const SEED_NOTES = ['Đạt yêu cầu vòng này.', 'Chưa đạt yêu cầu kỹ thuật cho level này.'];
const USER_TYPES = ['stage_changed', 'round_result_changed', 'interview_cancelled'];
function firstBackfillOutput(a: Application, seedStage: Stage | undefined, s: DemoState): boolean {
  if (!seedStageOk(a.stage, seedStage) || a.comments.length || a.ratings?.length) return false;
  const genId = new RegExp(`^int-${esc(a.id)}-r\\d+$`);
  const roundsOk = (a.interviews ?? []).every((i) =>
    genId.test(i.id) && !!i.stage && !i.resultHistory?.length && (!i.result || (SEED_HR.includes(i.result.by) && !i.result.note))
    && i.scorecards.every((c) => i.interviewers.includes(c.by) && SEED_NOTES.includes(c.note ?? '')) && (i.status !== 'scheduled' || i.scorecards.length === 0));
  const historyOk = a.history.every((h) => !h.note && !h.ruleId) && a.history[a.history.length - 1]?.stage === a.stage;
  const userActs = s.activities.some((x) => x.applicationId === a.id && USER_TYPES.includes(x.type));
  return roundsOk && historyOk && !userActs;
}

/** Rebuilds the given cards with today's InApps demo (the job gets the process too); everything else stays. */
function rebuild(s: DemoState, now: number, jobs: Set<string>, apps: Set<string>): DemoState {
  // Built from the whole save (so interviewers' other bookings are respected); only the listed cards change.
  const built = withInappsRounds(s, now, (a) => apps.has(a.id));
  const byJob = new Map(built.jobs.map((j) => [j.id, j]));
  return {
    ...built,
    jobs: s.jobs.map((j) => {
      const b = byJob.get(j.id);
      return b && jobs.has(j.id) ? { ...j, pipeline: b.pipeline, stageNames: b.stageNames } : j;
    }),
  };
}

/** job-8 / job-9 get the InApps process and their seeded rounds, when the save predates them and nobody edited them. */
function inappsRounds(s: DemoState, now: number, seed: DemoState): DemoState {
  const jobs = new Set(s.jobs.filter((j) => INAPPS_DEMO_JOBS.includes(j.id) && untouchedJob(j)).map((j) => j.id));
  if (!jobs.size) return s;
  const seedStage = new Map(seed.applications.map((a) => [a.id, a.stage]));
  const apps = new Set(s.applications.filter((a) => jobs.has(a.jobId) && untouchedApp(a, seedStage.get(a.id))).map((a) => a.id));
  return rebuild(s, now, jobs, apps);
}

/** The job still runs the InApps template exactly as the demo applied it (Vietnamese names, nothing renamed). */
function inappsJob(j: Job): boolean {
  const want = inappsProcess('vi', j);
  return usesInappsProcess(j) && JSON.stringify(j.stageNames ?? {}) === JSON.stringify(want.stageNames);
}

/**
 * Second pass (demo-data fixes): cards still exactly as the first backfill left them get today's corrected demo
 * (stable times on working days, full stage history, fitting candidates, no AI-screening ghost column, no
 * double-booked interviewer). Cards the user touched, and jobs whose columns were changed, are left alone.
 */
function inappsRoundsFix(s: DemoState, now: number, seed: DemoState): DemoState {
  const jobs = new Set(s.jobs.filter((j) => INAPPS_DEMO_JOBS.includes(j.id) && inappsJob(j)).map((j) => j.id));
  if (!jobs.size) return s;
  const seedStage = new Map(seed.applications.map((a) => [a.id, a.stage]));
  const apps = new Set(s.applications.filter((a) => jobs.has(a.jobId) && firstBackfillOutput(a, seedStage.get(a.id), s)).map((a) => a.id));
  return apps.size ? rebuild(s, now, jobs, apps) : s;
}

/**
 * The earlier backfills' "first round done, waiting for the result" card: still in the first round's column
 * (Assessment), exactly as they made it (see firstBackfillOutput), holding just its generated round (done, scored, no
 * result) and the next round (Technical Interview) already booked.
 */
function staleHrCard(a: Application, s: DemoState): boolean {
  if (a.stage !== 'assessment' || !firstBackfillOutput(a, 'assessment', s)) return false;
  const [first, next, ...more] = a.interviews ?? [];
  return !more.length && first?.stage === 'assessment' && first.status === 'done' && !first.result
    && next?.stage === 'interview' && next.status === 'scheduled' && !next.rescheduledFrom;
}

/**
 * Third pass (demo-data fix): a card never sits in a round's column with no result while the next round is already
 * booked. Such cards, when still exactly as the earlier backfills left them, get today's demo: the test passed (Đạt)
 * and the card in Technical Interview with that round booked, or (one card) a fresh test waiting for the result with
 * nothing later booked. Cards the user touched, and jobs whose columns were changed, are left alone.
 */
function inappsRoundsHr(s: DemoState, now: number): DemoState {
  const jobs = new Set(s.jobs.filter((j) => INAPPS_DEMO_JOBS.includes(j.id) && inappsJob(j)).map((j) => j.id));
  if (!jobs.size) return s;
  const apps = new Set(s.applications.filter((a) => jobs.has(a.jobId) && staleHrCard(a, s)).map((a) => a.id));
  return apps.size ? rebuild(s, now, jobs, apps) : s;
}

const BACKFILLS: [id: string, run: (s: DemoState, now: number, seed: DemoState) => DemoState][] = [
  [INAPPS_ROUNDS_BACKFILL, inappsRounds],
  [INAPPS_ROUNDS_FIX_BACKFILL, inappsRoundsFix],
  [INAPPS_ROUNDS_HR_BACKFILL, inappsRoundsHr],
];

/** Runs each backfill this save has not had yet and records it, so a later load never repeats it. `seed`: today's demo seed. */
export function applyBackfills(s: DemoState, now: number, seed: DemoState): DemoState {
  const done = new Set(s.backfills ?? []);
  let out = s;
  for (const [id, run] of BACKFILLS) {
    if (done.has(id)) continue;
    out = run(out, now, seed);
    done.add(id);
  }
  return done.size === (s.backfills ?? []).length ? s : { ...out, backfills: [...done] };
}
