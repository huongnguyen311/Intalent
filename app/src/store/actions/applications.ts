import { evaluateApplication, requirementsForJob } from '../../domain/aiEvaluation';
import { matchRule } from '../../domain/pipelineConfig';
import { normalizeRole } from '../../domain/permissions';
import { leavesProcess, upcomingRounds } from '../../domain/rounds';
import type { Activity, Application, ApplicationRating } from '../../domain/types';
import type { DemoActions, Env, Get, Set } from './types';

/** `by` on history entries and activities written by pipeline automation rules. */
export const AUTOMATION_ACTOR = 'InTalent Automation';

export function applicationActions(
  set: Set,
  get: Get,
  env: Env,
): Pick<DemoActions, 'addToPipeline' | 'moveStage' | 'addComment' | 'rateApplication' | 'runAiEvaluation' | 'runAutomations' | 'rescoreJd' | 'confirmAutoReject' | 'undoAutoReject' | 'dismissRejectEmail'> {
  return {
    runAiEvaluation(appId, by, opts) {
      const s = get();
      const app = s.applications.find((a) => a.id === appId);
      const candidate = app && s.candidates.find((c) => c.id === app.candidateId);
      const job = app && s.jobs.find((j) => j.id === app.jobId);
      if (!app) return undefined;
      if (!candidate || !job || app.handoff) {
        // Nothing to score: drop it from the queue so the card does not say "scoring" forever.
        if (app.aiPending) set((st) => ({ applications: st.applications.map((a) => (a.id === appId ? { ...a, aiPending: false } : a)) }));
        return undefined;
      }
      const at = env.now();
      const version = (app.aiEvaluations?.length ?? 0) + 1;
      const evaluation = evaluateApplication(candidate, requirementsForJob(job, s.jds, s.taxonomy), at, env.id('ai'));
      const activity: Activity = {
        type: 'ai_evaluated',
        candidateId: app.candidateId,
        applicationId: app.id,
        jobId: app.jobId,
        by,
        at,
        detail: `AI evaluation v${version}: ${evaluation.score}`,
      };
      set((st) => ({
        applications: st.applications.map((a) =>
          a.id === appId ? { ...a, aiPending: false, aiEvaluations: [...(a.aiEvaluations ?? []), evaluation] } : a),
        activities: [...st.activities, activity],
      }));
      // A re-score after a JD edit never runs the rules: editing a JD must not reject candidates in bulk.
      if (opts?.rules !== false) get().runAutomations(appId);
      return evaluation;
    },

    rescoreJd(jdId, by) {
      const s = get();
      const jobIds = new Set(s.jobs.filter((j) => j.jdId === jdId && j.status === 'open').map((j) => j.id));
      const ids = s.applications.filter((a) => jobIds.has(a.jobId) && !a.handoff && !leavesProcess(a.stage) && a.stage !== 'hired').map((a) => a.id);
      let n = 0;
      for (const id of ids) if (get().runAiEvaluation(id, by, { rules: false })) n++;
      return n;
    },

    runAutomations(appId) {
      let moves = 0;
      // A few hops at most, so a badly configured rule loop can never spin.
      for (let hop = 0; hop < 4; hop++) {
        const s = get();
        const app = s.applications.find((a) => a.id === appId);
        const job = app && s.jobs.find((j) => j.id === app.jobId);
        // A "do not hire" candidate is never pushed on by a rule: HR looks at the card first.
        const flagged = app && s.candidates.find((c) => c.id === app.candidateId)?.doNotHire;
        const rule = app && job && !flagged && matchRule(app, job);
        if (!rule) break;
        const from = app.stage;
        const note = `Automation: ${rule.when === 'on_enter' ? 'on entry' : `AI score ${rule.when === 'score_gte' ? '≥' : '<'} ${rule.score}`}`;
        if (!get().moveStage(appId, rule.to, AUTOMATION_ACTOR, undefined, note, { code: rule.rejectCode ?? (rule.to === 'rejected' ? 'other' : undefined), ruleId: rule.id })) break;
        // A rule never sends email; a rule rejection waits on the card until HR confirms it (or undoes it).
        if (rule.to === 'rejected') {
          const at = env.now();
          set((st) => ({ applications: st.applications.map((a) => (a.id === appId ? { ...a, autoRejected: { ruleId: rule.id, from, at } } : a)) }));
        }
        moves++;
      }
      return moves;
    },

    addToPipeline(candidateId, jobId, ctx) {
      const job = get().jobs.find((j) => j.id === jobId);
      if (!job || job.status !== 'open') return { ok: false, reason: 'job_not_open' };
      const dup = get().applications.find((a) => a.candidateId === candidateId && a.jobId === jobId);
      if (dup) return { ok: false, reason: 'duplicate', stage: dup.stage };
      const at = env.now();
      const application: Application = {
        id: env.id('app'),
        candidateId,
        jobId,
        stage: 'new',
        source: ctx.source,
        via: ctx.via,
        ...(ctx.campaignId ? { campaignId: ctx.campaignId } : {}),
        addedBy: ctx.by,
        addedAt: at,
        stageEnteredAt: at,
        history: [{ stage: 'new', at, by: ctx.by }],
        comments: [],
        aiPending: true,
      };
      const activity: Activity = {
        type: 'added_to_pipeline',
        candidateId,
        applicationId: application.id,
        jobId,
        by: ctx.by,
        at,
        detail: `Added to pipeline via ${ctx.via} (${ctx.source})`,
      };
      set((s) => ({ applications: [...s.applications, application], activities: [...s.activities, activity] }));
      // "On entry" rules (e.g. New -> Screening) fire right away; score rules wait for the AI.
      if (get().runAutomations(application.id) > 0) {
        return { ok: true, application: get().applications.find((a) => a.id === application.id) ?? application };
      }
      return { ok: true, application };
    },

    moveStage(appId, to, by, reason, note, opts) {
      const app = get().applications.find((a) => a.id === appId);
      // Handed-off hires belong to the onboarding tool now.
      if (!app || app.stage === to || app.handoff) return false;
      const trimmedNote = note?.trim() || undefined;
      // Re-opening a rejected candidate needs a reason (kept on the stage history next to the old rejection).
      if (app.stage === 'rejected' && !trimmedNote && !opts?.ruleId) return false;
      // Rejecting needs a reason; the move note doubles as that reason.
      const trimmed = reason?.trim() || (to === 'rejected' ? trimmedNote : undefined);
      const code = to === 'rejected' ? opts?.code : undefined;
      if (to === 'rejected' && !trimmed && !code) return false;
      const at = env.now();
      // A reason only belongs to the rejection it was given for.
      const { rejectedReason: _gone, rejectedCode: _code, autoRejected: _auto, rejectEmailDue: _due, ...kept } = app;
      // A Hiring Manager cannot email candidates: their rejection leaves the email decision to the recruiter.
      const hm = to === 'rejected' && normalizeRole(get().users.find((u) => u.id === by)?.role ?? '') === 'Hiring Manager';
      // Leaving the process (Rejected / Withdrawn) cancels the rounds still ahead, unless the user chose to keep them.
      const cancel = leavesProcess(to) && opts?.cancelUpcoming !== false ? upcomingRounds(app, new Date(at)) : [];
      const cancelIds = new Set(cancel.map((iv) => iv.id));
      const next: Application = {
        ...kept,
        ...(cancel.length ? { interviews: app.interviews?.map((iv) => (cancelIds.has(iv.id) ? { ...iv, status: 'cancelled' as const, panelMail: [...(iv.panelMail ?? []), { kind: 'cancel' as const, to: [...iv.interviewers], at }] } : iv)) } : {}),
        stage: to,
        stageEnteredAt: at,
        history: [...app.history, { stage: to, at, by, ...(trimmedNote ? { note: trimmedNote } : {}), ...(opts?.ruleId ? { ruleId: opts.ruleId } : {}) }],
        ...(to === 'rejected' && trimmed ? { rejectedReason: trimmed } : {}),
        ...(code ? { rejectedCode: code } : {}),
        ...(hm ? { rejectEmailDue: { by, at } } : {}),
      };
      const activity: Activity = {
        type: 'stage_changed',
        candidateId: app.candidateId,
        applicationId: app.id,
        jobId: app.jobId,
        by,
        at,
        detail: `${app.stage} to ${to}${code ? ` [${code}]` : ''}${trimmed || trimmedNote ? `: ${trimmed || trimmedNote}` : ''}`,
      };
      const cancelled: Activity[] = cancel.map((iv) => ({
        type: 'interview_cancelled', candidateId: app.candidateId, applicationId: app.id, jobId: app.jobId, by, at,
        detail: `${iv.round} cancelled (candidate ${to})`,
      }));
      set((s) => ({
        applications: s.applications.map((a) => (a.id === appId ? next : a)),
        activities: [...s.activities, activity, ...cancelled],
      }));
      return true;
    },

    confirmAutoReject(appId, by) {
      const app = get().applications.find((a) => a.id === appId);
      if (!app?.autoRejected || app.stage !== 'rejected') return false;
      const at = env.now();
      const { autoRejected: _a, ...rest } = app;
      set((s) => ({
        applications: s.applications.map((a) => (a.id === appId ? rest : a)),
        activities: [...s.activities, { type: 'stage_changed', candidateId: app.candidateId, applicationId: app.id, jobId: app.jobId, by, at, detail: 'Automatic rejection confirmed' }],
      }));
      return true;
    },

    undoAutoReject(appId, by) {
      const app = get().applications.find((a) => a.id === appId);
      if (!app?.autoRejected || app.stage !== 'rejected') return false;
      return get().moveStage(appId, app.autoRejected.from, by, undefined, 'Automatic rejection undone by HR');
    },

    dismissRejectEmail(appId) {
      const app = get().applications.find((a) => a.id === appId);
      if (!app?.rejectEmailDue) return false;
      const { rejectEmailDue: _d, ...rest } = app;
      set((s) => ({ applications: s.applications.map((a) => (a.id === appId ? rest : a)) }));
      return true;
    },

    addComment(appId, text, by) {
      const trimmed = text.trim();
      if (!trimmed || !get().applications.some((a) => a.id === appId)) return false;
      const comment = { by, at: env.now(), text: trimmed };
      set((s) => ({
        applications: s.applications.map((a) => (a.id === appId ? { ...a, comments: [...a.comments, comment] } : a)),
      }));
      return true;
    },

    rateApplication(appId, by, stars) {
      if (!Number.isInteger(stars) || stars < 1 || stars > 5) return false;
      if (!get().applications.some((a) => a.id === appId)) return false;
      const rating: ApplicationRating = { by, stars, at: env.now() };
      const upsert = (ratings: ApplicationRating[] = []) =>
        ratings.some((r) => r.by === by) ? ratings.map((r) => (r.by === by ? rating : r)) : [...ratings, rating];
      set((s) => ({
        applications: s.applications.map((a) => (a.id === appId ? { ...a, ratings: upsert(a.ratings) } : a)),
      }));
      return true;
    },
  };
}
