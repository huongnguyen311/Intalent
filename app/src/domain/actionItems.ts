import { isEnded } from './stages';
import { localStamp } from './hiring';
import { can, jobsInScope, normalizeRole } from './permissions';
import { isOverSla } from './pipeline';
import { isInterviewStage } from './rounds';
import { latestEvaluation } from './aiEvaluation';
import { offerExpired } from './offerExpiry';
import type { Application, Interview, Job, User } from './types';

/**
 * Most urgent first: an accepted decision waiting on paperwork, then missing feedback, then an interview round with
 * nothing on the calendar, then late, then fresh.
 */
export type ActionKind =
  | 'offer' | 'auto_reject' | 'reject_email' | 'offer_expired' | 'scorecard' | 'round_result' | 'schedule' | 'overdue'
  | 'ai_failed' | 'new';
const ORDER: ActionKind[] = ['offer', 'auto_reject', 'reject_email', 'offer_expired', 'scorecard', 'round_result', 'schedule', 'overdue', 'ai_failed', 'new'];

/** Kinds the mockup fixture never had (it keeps its original to-do list). */
export const APP_ONLY_KINDS: ActionKind[] = ['schedule', 'auto_reject', 'reject_email', 'offer_expired', 'round_result', 'ai_failed'];

export interface ActionItem {
  kind: ActionKind;
  appId: string;
  jobId: string;
  candidateId: string;
  /** For `scorecard`: the panel members who have not sent theirs. */
  waitingOn?: string[];
  /** For `round_result`: the round with no result yet; for `reject_email`: the Hiring Manager who rejected. */
  round?: string;
  interviewId?: string;
  by?: string;
}

/** How long a new application counts as "new" for the to-do list. */
const NEW_DAYS = 3;
const DAY = 86_400_000;

/** How long after a round's start HR has to record Đạt / Không đạt before the to-do list asks for it. */
export const RESULT_DUE_HOURS = 24;

/** The earliest past round (not cancelled) with no result more than RESULT_DUE_HOURS after it started. */
export function roundAwaitingResult(app: Pick<Application, 'interviews'>, now: number): Interview | undefined {
  return (app.interviews ?? [])
    .filter((iv) => iv.status !== 'cancelled' && !iv.result && Date.parse(iv.at) + RESULT_DUE_HOURS * 3_600_000 <= now)
    .sort((a, b) => a.at.localeCompare(b.at))[0];
}

/** Panel members of past, not-cancelled rounds who still owe a scorecard. */
function missingScorecards(app: Application, now: number): string[] {
  const owed = new Set<string>();
  for (const iv of app.interviews ?? []) {
    if (iv.status === 'cancelled' || Date.parse(iv.at) > now) continue;
    for (const u of iv.interviewers) if (!iv.scorecards.some((c) => c.by === u)) owed.add(u);
  }
  return [...owed];
}

/**
 * Whether the card sits in an interview-type column with no round for it: nothing scheduled for today or later, and
 * no (not cancelled) round of this stage or held since the card entered it. Happens when "Schedule interview" was
 * cancelled after a move.
 */
export function needsScheduling(app: Pick<Application, 'stage' | 'interviews' | 'stageEnteredAt' | 'addedAt'>, now: number): boolean {
  if (!isInterviewStage(app.stage)) return false;
  const today = localStamp(new Date(now)).slice(0, 10);
  const entered = localStamp(new Date(Date.parse(app.stageEnteredAt || app.addedAt) || 0)).slice(0, 10);
  return !(app.interviews ?? []).some(
    (iv) => iv.status !== 'cancelled' && (iv.stage === app.stage || iv.at.slice(0, 10) >= today || iv.at.slice(0, 10) >= entered),
  );
}

/**
 * The signed-in user's to-do list, one item per application (its most urgent reason), scoped to the jobs they
 * work on, in priority order. Interviewers only see the scorecards they owe. Handed-off and closed-out
 * applications never appear.
 */
export function actionItems(apps: Application[], jobs: Job[], user: User | undefined, now: number = Date.now()): ActionItem[] {
  if (!user) return [];
  const interviewer = normalizeRole(user.role) === 'Interviewer';
  const scope = new Map(jobsInScope(user, jobs).map((j) => [j.id, j]));
  const items: ActionItem[] = [];
  for (const app of apps) {
    if (app.handoff) continue;
    const base = { appId: app.id, jobId: app.jobId, candidateId: app.candidateId };
    // Two Rejected cards still need the recruiter: a rule's rejection waiting for confirmation, and a Hiring
    // Manager's rejection whose email nobody has decided on.
    // Both are the recruiting team's calls (they email candidates), never a Hiring Manager's.
    if (app.stage === 'rejected' && !interviewer && scope.has(app.jobId) && can(user, 'pipeline.move') && can(user, 'email.send')) {
      if (app.autoRejected) items.push({ kind: 'auto_reject', ...base });
      else if (app.rejectEmailDue) items.push({ kind: 'reject_email', ...base, by: app.rejectEmailDue.by });
    }
    if (isEnded(app.stage)) continue;
    const owed = missingScorecards(app, now);
    if (interviewer) {
      if (owed.includes(user.id)) items.push({ kind: 'scorecard', ...base, waitingOn: [user.id] });
      continue;
    }
    const job = scope.get(app.jobId);
    if (!job) continue;
    const awaiting = can(user, 'interview.schedule') ? roundAwaitingResult(app, now) : undefined;
    const kind: ActionKind | undefined =
      app.stage === 'offer' && !app.offer && can(user, 'offer.manage') ? 'offer'
      : app.offer && offerExpired(app.offer, now) && can(user, 'offer.manage') ? 'offer_expired'
      : owed.length ? 'scorecard'
      : awaiting ? 'round_result'
      : can(user, 'interview.schedule') && needsScheduling(app, now) ? 'schedule'
      : isOverSla(app, job, now) ? 'overdue'
      : latestEvaluation(app)?.noCriteria && !app.aiPending ? 'ai_failed'
      : app.stage === 'new' && now - Date.parse(app.addedAt) < NEW_DAYS * DAY ? 'new'
      : undefined;
    if (kind) items.push({ kind, ...base, ...(kind === 'scorecard' ? { waitingOn: owed } : {}), ...(kind === 'round_result' ? { round: awaiting!.round, interviewId: awaiting!.id } : {}) });
  }
  // Priority: the kind first (ORDER), then, within a kind, whatever has sat longest in its current stage.
  const since = new Map(apps.map((a) => [a.id, Date.parse(a.stageEnteredAt || a.addedAt)]));
  return items.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (since.get(a.appId) ?? 0) - (since.get(b.appId) ?? 0));
}
