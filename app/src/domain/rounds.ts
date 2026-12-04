import { localStamp } from './hiring';
import { can, roleOf } from './permissions';
import { FIXED_START, jobStageLabel, jobStages } from './pipelineConfig';
import { CUSTOM_STAGES, FORWARD_STAGES, isClosedOut } from './stages';
import type { Application, Interview, Job, Lang, Stage, User } from './types';

/*
 * Interview rounds tied to the job's pipeline (HR feedback #4): the InApps process template, which stage a round
 * belongs to, its pass / fail result, and per-stage pass rates for the Dashboard.
 */

/**
 * "Quy trình InApps": Applied → Screening → Assessment → Technical Interview → Manager Interview → Offer → Hired
 * (Failed outside the flow). The standard stage keys in this order; it is also the default pipeline (DEFAULT_PIPELINE)
 * and the standard labels read the same, so reports stay comparable across jobs.
 */
export const INAPPS_PIPELINE: Stage[] = ['screening', 'assessment', 'interview', 'final_interview', 'offer'];

export { INAPPS_STAGE_NAMES } from './pipelineConfig';
import { INAPPS_STAGE_NAMES } from './pipelineConfig';

/** The job fields the InApps template sets (Withdrawn stays on when the job had it). */
export function inappsProcess(lang: Lang, job?: Pick<Job, 'pipeline'>): Required<Pick<Job, 'pipeline' | 'stageNames'>> {
  const withdrawn = job?.pipeline?.includes('withdrawn') ? (['withdrawn'] as Stage[]) : [];
  return { pipeline: [...INAPPS_PIPELINE, ...withdrawn], stageNames: { ...INAPPS_STAGE_NAMES[lang] } };
}

/** Whether the job's middle columns already are the InApps rounds, in order. */
export function usesInappsProcess(job: Pick<Job, 'pipeline'>): boolean {
  const mid = (job.pipeline ?? []).filter((s) => s !== 'withdrawn');
  return mid.length === INAPPS_PIPELINE.length && mid.every((s, i) => s === INAPPS_PIPELINE[i]);
}

/** Stages that are held as interview rounds (scheduled with a panel and scorecards); custom columns count too. */
export const INTERVIEW_STAGES: Stage[] = ['interview', 'assessment', 'final_interview', ...CUSTOM_STAGES];
export const isInterviewStage = (s: Stage): boolean => INTERVIEW_STAGES.includes(s);

type JobLike = Pick<Job, 'pipeline'>;

/** The job's forward columns in board order (New … Hired), occupied removed columns included. */
export function forwardOrder(job: JobLike, apps: Pick<Application, 'stage'>[] = []): Stage[] {
  return jobStages(job, apps).filter((s) => FORWARD_STAGES.includes(s));
}

/** The job's interview-type columns, in board order: the choices for an interview's round. */
export const interviewStagesOf = (job: JobLike, apps: Pick<Application, 'stage'>[] = []): Stage[] =>
  forwardOrder(job, apps).filter(isInterviewStage);

/**
 * Round preselected when scheduling: the card's own stage when it is an interview round, else the first interview
 * round after it in the job's order; undefined (free text "Other…") when the card is past every round.
 */
export function defaultRoundStage(job: JobLike, current: Stage, apps: Pick<Application, 'stage'>[] = []): Stage | undefined {
  const order = forwardOrder(job, apps);
  const rounds = order.filter(isInterviewStage);
  if (rounds.includes(current)) return current;
  const at = order.indexOf(current);
  if (at < 0) return undefined;
  return rounds.find((s) => order.indexOf(s) > at);
}

/** The column after `stage` in the job's forward order (undefined at Hired or outside the flow). */
export function nextStageOf(job: JobLike, stage: Stage, apps: Pick<Application, 'stage'>[] = []): Stage | undefined {
  const order = forwardOrder(job, apps);
  const i = order.indexOf(stage);
  return i >= 0 ? order[i + 1] : undefined;
}

/** Whether `from` comes before `to` in the job's forward order (used to move a card forward on scheduling / passing). */
export function isBefore(job: JobLike, from: Stage, to: Stage, apps: Pick<Application, 'stage'>[] = []): boolean {
  const order = forwardOrder(job, apps);
  return order.includes(from) && order.includes(to) && order.indexOf(from) < order.indexOf(to);
}

/**
 * Round names the older demo seed stores in English (rounds with no stage). The seed is shared by both UI languages,
 * so they are translated when shown instead of being rewritten in the data; anything typed by a user shows as typed.
 */
const LEGACY_ROUND_NAMES: Record<string, Record<Lang, string>> = {
  'Technical interview': { en: 'Technical interview', vi: 'Phỏng vấn kỹ thuật' },
  'Technical Interview': { en: 'Technical Interview', vi: 'Phỏng vấn chuyên môn' },
  'Manager Interview': { en: 'Manager Interview', vi: 'Phỏng vấn quản lý' },
  'Assessment': { en: 'Assessment', vi: 'Bài test' },
  'Final interview': { en: 'Final interview', vi: 'Phỏng vấn cuối' },
  'HR screening call': { en: 'HR screening call', vi: 'Gọi điện sàng lọc (HR)' },
  'HR interview': { en: 'HR interview', vi: 'Phỏng vấn HR' },
  'Test / technical interview': { en: 'Test / technical interview', vi: 'Bài test / PV kỹ thuật' },
  'Manager interview': { en: 'Manager interview', vi: 'Phỏng vấn quản lý' },
};

/** A stored round name in the UI language (only the seed's legacy English names change). */
export const roundName = (round: string, lang: Lang): string => LEGACY_ROUND_NAMES[round]?.[lang] ?? round;

/** The round's name for display: the job's label for its stage when it has one, else the stored text. */
export function roundLabel(iv: Pick<Interview, 'round' | 'stage'>, job: Pick<Job, 'stageNames'> | undefined, lang: Lang): string {
  return iv.stage ? jobStageLabel(job, iv.stage, lang) : roundName(iv.round, lang);
}

/** Moves that take a candidate out of the process: their upcoming rounds are cancelled (by default). */
export const leavesProcess = (to: Stage): boolean => to === 'rejected' || to === 'withdrawn';

/** Scheduled rounds that have not started yet at `now` (a past, unscored round may still get its scorecards). */
export function upcomingRounds(app: Pick<Application, 'interviews'>, now: Date = new Date()): Interview[] {
  const stamp = localStamp(now);
  return (app.interviews ?? []).filter((iv) => iv.status === 'scheduled' && iv.at >= stamp).sort((a, b) => a.at.localeCompare(b.at));
}

/** The round whose result the kanban card shows: the latest (by time) round that has one. */
export function latestRoundResult(app: Pick<Application, 'interviews'>): Interview | undefined {
  return roundHistory(app).filter((iv) => iv.result).pop();
}

/**
 * Who may record Đạt / Không đạt: whoever may move cards (Recruiter, Lead, Super Admin; Hiring Managers decide too),
 * once the round is done or at least one scorecard is in. Cancelled rounds have no result.
 */
export function canSetRoundResult(user: Pick<User, 'role'> | undefined, iv: Pick<Interview, 'status' | 'scorecards'>): boolean {
  if (!can(user, 'pipeline.move') || iv.status === 'cancelled') return false;
  return iv.status === 'done' || iv.scorecards.length > 0;
}

/**
 * Who may change or clear a recorded result: whoever recorded it (while they may still move cards), and Recruitment
 * Lead / Super Admin for any round.
 */
export function canChangeRoundResult(user: Pick<User, 'id' | 'role'> | undefined, iv: Pick<Interview, 'result' | 'status'>): boolean {
  if (!user || !iv.result || iv.status === 'cancelled' || !can(user, 'pipeline.move')) return false;
  const role = roleOf(user.role);
  return iv.result.by === user.id || role === 'Recruitment Lead' || role === 'Super Admin';
}

/** Corrections kept on a round (older ones drop off; the audit log keeps them all). */
export const RESULT_HISTORY_MAX = 10;

/**
 * Whether the card disagrees with a round's (changed) result, which the user then fixes by hand (nothing moves on
 * its own): 'active' = Không đạt while the card is still in the flow, 'rejected' = Đạt while the card is Rejected.
 */
export function resultConflict(stage: Stage, outcome: 'pass' | 'fail' | undefined): 'active' | 'rejected' | undefined {
  if (outcome === 'fail' && !isClosedOut(stage)) return 'active';
  if (outcome === 'pass' && stage === 'rejected') return 'rejected';
  return undefined;
}

/** Rounds of an application that ran (not cancelled), oldest first: the "round history" trail. */
export const roundHistory = (app: Pick<Application, 'interviews'>): Interview[] =>
  (app.interviews ?? []).filter((iv) => iv.status !== 'cancelled').sort((a, b) => a.at.localeCompare(b.at));

/** One row of the pass-rate report: how many applications reached the stage and how many went on to the next. */
export type StageConversion = {
  stage: Stage;
  reached: number;
  /** Reached the next stage of the order (undefined on the last stage). */
  next?: number;
  /** next / reached in whole %, undefined when nobody reached the stage or it is the last one. */
  rate?: number;
  /** Round results recorded on interviews of this stage. */
  pass: number;
  fail: number;
};

/**
 * Pass rate per round ("Tỷ lệ qua vòng"). An application reached a stage when its furthest stage (current or in
 * its history) sits at or after it in `order`; skipping a stage counts as passing through it, like the funnel.
 * Rejected / withdrawn applications count up to the furthest stage they reached before leaving.
 * `order` is the job's forward columns, or the standard stages across jobs. Pure: callers pre-filter by period/job.
 */
export function stageConversion(apps: Pick<Application, 'stage' | 'history' | 'interviews'>[], order: Stage[]): StageConversion[] {
  const furthest = apps.map((a) => Math.max(-1, ...[a.stage, ...a.history.map((h) => h.stage)].map((s) => order.indexOf(s))));
  const reachedAt = (i: number) => furthest.filter((f) => f >= i).length;
  const results = apps.flatMap((a) => a.interviews ?? []).filter((iv) => iv.result && iv.stage && iv.status !== 'cancelled');
  return order.map((stage, i) => {
    const reached = reachedAt(i);
    const last = i === order.length - 1;
    const next = last ? undefined : reachedAt(i + 1);
    const mine = results.filter((iv) => iv.stage === stage);
    return {
      stage,
      reached,
      next,
      rate: next !== undefined && reached ? Math.round((100 * next) / reached) : undefined,
      pass: mine.filter((iv) => iv.result!.outcome === 'pass').length,
      fail: mine.filter((iv) => iv.result!.outcome === 'fail').length,
    };
  });
}

/** Standard order for the cross-job report: New, the built-in rounds, Offer, Hired (custom columns are job-specific). */
export const STANDARD_ORDER: Stage[] = [...FIXED_START, 'screening', 'assessment', 'interview', 'final_interview', 'offer', 'hired'];

/** The pass-rate report for the Dashboard: one job's own columns, or the standard stages any of `jobs` runs. */
export function passRateReport(
  apps: Pick<Application, 'jobId' | 'addedAt' | 'stage' | 'history' | 'interviews'>[],
  jobs: Pick<Job, 'id' | 'pipeline'>[],
  jobId: string | undefined,
  from = -Infinity,
  until = Infinity,
): StageConversion[] {
  // Same cohort as the funnel: applications added in the period.
  const cohort = apps.filter((a) => {
    const t = Date.parse(a.addedAt);
    return t >= from && t <= until;
  });
  const job = jobId ? jobs.find((j) => j.id === jobId) : undefined;
  if (job) {
    const mine = cohort.filter((a) => a.jobId === job.id);
    return stageConversion(mine, forwardOrder(job, apps.filter((a) => a.jobId === job.id)));
  }
  const ids = new Set(jobs.map((j) => j.id));
  const used = new Set(jobs.flatMap((j) => forwardOrder(j)));
  const order = STANDARD_ORDER.filter((s) => used.has(s) || s === 'new' || s === 'hired');
  return stageConversion(cohort.filter((a) => ids.has(a.jobId)), order);
}
