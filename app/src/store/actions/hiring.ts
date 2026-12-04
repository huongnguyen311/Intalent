import { FORWARD_STAGES, isClosedOut, isEnded } from '../../domain/stages';
import { HANDOFF_TARGET, interviewTime, isLocked, missingVars, offerFinal } from '../../domain/hiring';
import type { Activity, Application, Interview, Offer, Scorecard, SentEmail, Stage } from '../../domain/types';
import { stageEnabled } from '../../domain/pipelineConfig';
import { offerExpired } from '../../domain/offerExpiry';
import { dueReminders } from '../../domain/panelMail';
import { normalizeRole } from '../../domain/permissions';
import { canChangeRoundResult, isBefore, RESULT_HISTORY_MAX } from '../../domain/rounds';
import { criteriaOf, lockedKeys, templateFor, validScores } from '../../domain/scorecard';
import type { DemoActions, Env, Get, Set } from './types';

type Keys =
  | 'sendEmail'
  | 'scheduleInterview'
  | 'cancelInterview'
  | 'rescheduleInterview'
  | 'setRoundResult'
  | 'changeRoundResult'
  | 'submitScorecard'
  | 'saveOffer'
  | 'markOfferSent'
  | 'respondOffer'
  | 'handOff'
  | 'revokeHandoff'
  | 'sendDueReminders';

/** Interviews, scorecards, offers, the (simulated) email log and the hand-off to the onboarding tool. */
export function hiringActions(set: Set, get: Get, env: Env): Pick<DemoActions, Keys> {
  const findApp = (id: string) => get().applications.find((a) => a.id === id);
  const patchApp = (id: string, fn: (a: Application) => Application, activity?: Omit<Activity, 'at' | 'candidateId' | 'jobId' | 'applicationId'>) => {
    const app = findApp(id);
    if (!app) return;
    const at = env.now();
    set((s) => ({
      applications: s.applications.map((a) => (a.id === id ? fn(a) : a)),
      ...(activity
        ? { activities: [...s.activities, { ...activity, at, candidateId: app.candidateId, applicationId: app.id, jobId: app.jobId }] }
        : {}),
    }));
  };
  /** Moves forward to `to` when the application is still before it (never backwards, never out of Rejected). */
  const advanceTo = (appId: string, to: Stage, by: string, note: string) => {
    const order: string[] = FORWARD_STAGES;
    const app = findApp(appId);
    // Like an automation, never into a column this job has removed (Hired is always there).
    const job = app && get().jobs.find((j) => j.id === app.jobId);
    if (job && !stageEnabled(job, to)) return;
    if (!app) return;
    // "Before" follows the job's own column order (a job may run its rounds in another order than the standard one).
    const apps = job ? get().applications.filter((a) => a.jobId === job.id) : [];
    const earlier = job ? isBefore(job, app.stage, to, apps) : order.includes(app.stage) && order.indexOf(app.stage) < order.indexOf(to);
    if (earlier) get().moveStage(appId, to, by, undefined, note);
  };

  return {
    sendEmail(input, by) {
      const candidate = get().candidates.find((c) => c.id === input.candidateId);
      const to = candidate?.email?.trim();
      if (!candidate || !to || !input.subject.trim() || !input.body.trim()) return null;
      // An unfilled {{placeholder}} never reaches a candidate (the composer and automatic emails check first).
      if (missingVars(input.subject, input.body).length) return null;
      const email: SentEmail = {
        id: env.id('mail'),
        candidateId: candidate.id,
        ...(input.applicationId ? { applicationId: input.applicationId } : {}),
        ...(input.templateId ? { templateId: input.templateId } : {}),
        ...(input.interviewId ? { interviewId: input.interviewId } : {}),
        ...(input.auto ? { auto: true } : {}),
        to,
        subject: input.subject.trim(),
        body: input.body,
        by,
        at: env.now(),
      };
      const app = input.applicationId ? findApp(input.applicationId) : undefined;
      const activity: Activity = {
        type: 'email_sent', candidateId: candidate.id, by, at: email.at, detail: `Email sent: ${email.subject}`,
        ...(app ? { applicationId: app.id, jobId: app.jobId } : {}),
      };
      set((s) => ({
        emails: [...s.emails, email],
        activities: [...s.activities, activity],
        // Any email to a candidate a Hiring Manager rejected settles the recruiter's "send the rejection?" to-do.
        ...(app?.rejectEmailDue ? { applications: s.applications.map((a) => (a.id === app.id ? (({ rejectEmailDue: _d, ...r }) => r)(a) : a)) } : {}),
      }));
      return email;
    },

    scheduleInterview(appId, input, by, opts) {
      const app = findApp(appId);
      if (!app || isLocked(app) || isEnded(app.stage)) return null;
      if (!input.round.trim() || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.at) || input.interviewers.length === 0) return null;
      if (!(input.durationMin > 0)) return null;
      const { stage, ...rest } = input;
      const interview: Interview = {
        id: env.id('int'), ...rest, ...(stage ? { stage } : {}), round: input.round.trim(), place: input.place.trim(),
        status: 'scheduled', scorecards: [], createdBy: by,
        // Each panel member gets an email with a calendar file (.ics) and a direct link to their scorecard.
        panelMail: [{ kind: 'invite', to: [...input.interviewers], at: env.now() }],
      };
      patchApp(appId, (a) => ({ ...a, interviews: [...(a.interviews ?? []), interview] }), {
        type: 'interview_scheduled', by, detail: `${interview.round} scheduled for ${interviewTime(interview.at)}`,
      });
      // A round picked from the pipeline moves the card to that round; a free-text round to the first interview column.
      if (opts?.advance !== false) advanceTo(appId, stage ?? 'interview', by, `${interview.round}: ${interviewTime(interview.at)}`);
      return interview;
    },

    rescheduleInterview(appId, interviewId, input, by) {
      const app = findApp(appId);
      const iv = app?.interviews?.find((i) => i.id === interviewId);
      if (!app || !iv || isLocked(app) || iv.status !== 'scheduled') return null;
      if (!input.round.trim() || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.at) || input.interviewers.length === 0 || !(input.durationMin > 0)) return null;
      const { stage, ...rest } = input;
      const moved = rest.at !== iv.at;
      const next: Interview = {
        ...iv, ...rest, stage, round: input.round.trim(), place: input.place.trim(),
        // Only a new time counts as a reschedule; fixing the room or the panel keeps the original "moved from".
        ...(moved ? { rescheduledFrom: iv.at } : {}),
        // The panel (old and new members) gets the updated invite; its .ics replaces the old calendar entry.
        panelMail: [...(iv.panelMail ?? []), { kind: 'update', to: [...new Set([...iv.interviewers, ...input.interviewers])], at: env.now() }],
      };
      if (!next.stage) delete next.stage;
      const what = moved ? `${interviewTime(iv.at)} → ${interviewTime(next.at)}` : 'details updated';
      patchApp(appId, (a) => ({ ...a, interviews: a.interviews?.map((i) => (i.id === interviewId ? next : i)) }), {
        type: 'interview_rescheduled', by, detail: `${next.round} rescheduled: ${what}`,
      });
      return next;
    },

    setRoundResult(appId, interviewId, outcome, by, note) {
      const app = findApp(appId);
      const iv = app?.interviews?.find((i) => i.id === interviewId);
      if (!app || !iv || isLocked(app) || iv.status === 'cancelled') return false;
      // A verdict needs something to decide on: the round has run, or at least one interviewer has sent a scorecard.
      if (iv.status !== 'done' && iv.scorecards.length === 0) return false;
      const result = { outcome, by, at: env.now(), ...(note?.trim() ? { note: note.trim() } : {}) };
      patchApp(appId, (a) => ({ ...a, interviews: a.interviews?.map((i) => (i.id === interviewId ? { ...i, result } : i)) }), {
        type: 'round_result', by, detail: `${iv.round}: ${outcome === 'pass' ? 'passed' : 'failed'}${result.note ? ` (${result.note})` : ''}`,
      });
      return true;
    },

    changeRoundResult(appId, interviewId, outcome, by, reason) {
      const app = findApp(appId);
      const iv = app?.interviews?.find((i) => i.id === interviewId);
      const why = reason.trim();
      if (!app || !iv?.result || isLocked(app) || !why) return false;
      if (!canChangeRoundResult(get().users.find((u) => u.id === by), iv)) return false;
      const from = iv.result.outcome;
      if (from === outcome) return false;
      const at = env.now();
      const change = { from, ...(outcome ? { outcome } : {}), by, at, reason: why };
      const word = (o?: 'pass' | 'fail') => (o === 'pass' ? 'passed' : o === 'fail' ? 'failed' : 'cleared');
      patchApp(appId, (a) => ({
        ...a,
        interviews: a.interviews?.map((i) => {
          if (i.id !== interviewId) return i;
          const { result: _old, ...rest } = i;
          const resultHistory = [...(i.resultHistory ?? []), change].slice(-RESULT_HISTORY_MAX);
          return { ...rest, ...(outcome ? { result: { outcome, by, at, note: why } } : {}), resultHistory };
        }),
      }), {
        type: 'round_result_changed', by, detail: `${iv.round}: ${word(from)} → ${word(outcome)}. Reason: ${why}`,
      });
      return true;
    },

    cancelInterview(appId, interviewId, by) {
      const app = findApp(appId);
      const iv = app?.interviews?.find((i) => i.id === interviewId);
      if (!app || !iv || isLocked(app) || iv.status !== 'scheduled') return false;
      const mail = { kind: 'cancel' as const, to: [...iv.interviewers], at: env.now() };
      patchApp(appId, (a) => ({ ...a, interviews: a.interviews?.map((i) => (i.id === interviewId ? { ...i, status: 'cancelled', panelMail: [...(i.panelMail ?? []), mail] } : i)) }), {
        type: 'interview_cancelled', by, detail: `${iv.round} cancelled`,
      });
      return true;
    },

    submitScorecard(appId, interviewId, input, by) {
      const app = findApp(appId);
      const iv = app?.interviews?.find((i) => i.id === interviewId);
      if (!app || !iv || isLocked(app) || iv.status === 'cancelled') return false;
      const na = input.notAssessed ?? [];
      if (!validScores(input.scores, criteriaOf(input), na)) return false;
      // Skipping a criterion needs the reason in the note.
      if (na.length > 0 && !input.note?.trim()) return false;
      // A card built on the round's template must keep every locked core competency (they cannot be removed).
      if (input.criteria) {
        const job = get().jobs.find((j) => j.id === app.jobId);
        const keys = new Set(input.criteria.map((c) => c.key));
        if ([...lockedKeys(templateFor(iv, job, get().jds))].some((k) => !keys.has(k))) return false;
      }
      // Unscored skills are dropped so the average only counts what was assessed.
      const scores = Object.fromEntries(Object.entries(input.scores).filter(([, n]) => n > 0));
      const card: Scorecard = { ...input, scores, ...(na.length ? { notAssessed: na } : { notAssessed: undefined }), note: input.note?.trim() || undefined, by, at: env.now() };
      const cards = iv.scorecards.some((c) => c.by === by) ? iv.scorecards.map((c) => (c.by === by ? card : c)) : [...iv.scorecards, card];
      patchApp(
        appId,
        (a) => ({ ...a, interviews: a.interviews?.map((i) => (i.id === interviewId ? { ...i, status: 'done', scorecards: cards } : i)) }),
        { type: 'scorecard_submitted', by, detail: `Scorecard for ${iv.round}: ${input.recommendation}` },
      );
      return true;
    },

    saveOffer(appId, input, by) {
      const app = findApp(appId);
      if (!app || isLocked(app) || isClosedOut(app.stage) || offerFinal(app)) return false;
      if (!(input.salary > 0) || !input.startDate || !input.validUntil || !input.contract.trim()) return false;
      const at = env.now();
      const offer: Offer = {
        ...input, note: input.note?.trim() || undefined, contract: input.contract.trim(),
        // Editing a sent or declined offer turns it back into a draft to be sent again.
        status: 'draft', createdBy: app.offer?.createdBy ?? by, updatedAt: at,
      };
      patchApp(appId, (a) => ({ ...a, offer }), { type: 'offer_updated', by, detail: app.offer ? 'Offer updated' : 'Offer created' });
      advanceTo(appId, 'offer', by, 'Offer drafted');
      return true;
    },

    markOfferSent(appId, by) {
      const app = findApp(appId);
      if (!app?.offer || isLocked(app) || offerFinal(app)) return false;
      const at = env.now();
      patchApp(appId, (a) => ({ ...a, offer: a.offer && { ...a.offer, status: 'sent', sentAt: at, declineReason: undefined, respondedAt: undefined } }), {
        type: 'offer_updated', by, detail: 'Offer sent',
      });
      return true;
    },

    respondOffer(appId, accepted, by, reason) {
      const app = findApp(appId);
      // A sent offer, a draft answered outside the system (phone, in person, no email on file), or an accepted
      // offer whose candidate has since left Hired (they backed out) can be recorded.
      if (!app?.offer || isLocked(app) || offerFinal(app) || app.offer.status === 'declined') return false;
      if (accepted && app.offer.status === 'accepted') return false;
      // Past its answer date the candidate can no longer answer on the portal; HR extends it (or records the answer).
      if (offerExpired(app.offer, Date.parse(env.now())) && normalizeRole(get().users.find((u) => u.id === by)?.role ?? '') === 'Candidate') return false;
      const why = reason?.trim();
      if (!accepted && !why) return false;
      const at = env.now();
      patchApp(
        appId,
        (a) => ({ ...a, offer: a.offer && { ...a.offer, status: accepted ? 'accepted' : 'declined', respondedAt: at, ...(why && !accepted ? { declineReason: why } : {}) } }),
        { type: 'offer_updated', by, detail: accepted ? 'Offer accepted' : `Offer declined: ${why}` },
      );
      if (accepted) advanceTo(appId, 'hired', by, 'Offer accepted');
      // A declined offer ends the process: Rejected with "Candidate declined the offer", no rejection email.
      // HR can still re-open the candidate (with a reason) to negotiate again.
      else if (!isEnded(findApp(appId)?.stage ?? 'rejected')) get().moveStage(appId, 'rejected', by, why, undefined, { code: 'offer_declined' });
      return true;
    },

    sendDueReminders(now) {
      const at = Date.parse(now ?? env.now());
      let n = 0;
      const next = get().applications.map((a) => {
        if (a.handoff) return a;
        const due = dueReminders(a, at);
        if (!due.length) return a;
        n += due.length;
        return {
          ...a,
          interviews: a.interviews?.map((iv) => {
            const mine = due.filter((d) => d.interviewId === iv.id).map((d) => d.mail);
            return mine.length ? { ...iv, panelMail: [...(iv.panelMail ?? []), ...mine] } : iv;
          }),
        };
      });
      if (n) set({ applications: next });
      return n;
    },

    handOff(appId, by) {
      const app = findApp(appId);
      // The HRM needs the agreed salary and start date: no hand-off without an accepted offer.
      if (!app || app.stage !== 'hired' || isLocked(app) || app.offer?.status !== 'accepted') return false;
      patchApp(appId, (a) => ({ ...a, handoff: { at: env.now(), by, target: HANDOFF_TARGET } }), {
        type: 'handed_off', by, detail: `Handed off to ${HANDOFF_TARGET}`,
      });
      return true;
    },

    revokeHandoff(appId, by, reason) {
      const app = findApp(appId);
      const why = reason.trim();
      if (!app?.handoff || !why) return false;
      const { handoff, ...rest } = app;
      const at = env.now();
      set((s) => ({
        applications: s.applications.map((a) => (a.id === appId ? rest : a)),
        activities: [...s.activities, { type: 'handoff_revoked', by, at, candidateId: app.candidateId, applicationId: app.id, jobId: app.jobId, detail: `Hand-off to ${handoff.target} revoked: ${why}` }],
      }));
      return true;
    },
  };
}
