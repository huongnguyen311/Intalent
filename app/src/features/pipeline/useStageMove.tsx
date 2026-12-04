import { useState } from 'react';
import { toast } from '../../components/Toast';
import { EMAIL_LANG, interviewTime, localStamp, stageEmail, TEMPLATE, templateName } from '../../domain/hiring';
import { can } from '../../domain/permissions';
import { jobStageLabel } from '../../domain/pipelineConfig';
import { isInterviewStage, leavesProcess, roundLabel, upcomingRounds } from '../../domain/rounds';
import type { RejectCode, Stage } from '../../domain/types';
import { useLang, useT } from '../../i18n/i18n';
import { currentUser, me } from '../../store/session';
import { useStore } from '../../store/store';
import { stageMoveVars, toastNotSent, trySendTemplate } from '../hiring/emailVars';
import { InterviewDialog } from '../hiring/InterviewDialog';
import { JobStageProvider } from './jobStageContext';
import { MoveDialog } from './MoveDialog';
import { commitMove, handleDrop } from './moves';

/**
 * Stage moves with the note dialog, shared by every screen that offers "Move to…" (pipeline board/list, My interviews).
 * `move` validates one move and opens the dialog; `moveMany` does the same for a bulk selection (cards that cannot
 * move are skipped and reported). `dialog` must be rendered once by the caller.
 */
export function useStageMove() {
  const t = useT();
  const [lang] = useLang();
  const [pending, setPending] = useState<{ appIds: string[]; to: Stage; onDone?: () => void } | null>(null);
  // After a confirmed move into an interview stage with "Schedule the interview now": the card to schedule.
  const [scheduling, setScheduling] = useState<string | null>(null);
  // Rejected / Withdrawn: cancel the cards' upcoming rounds (ticked by default each time the dialog opens).
  const [cancelUpcoming, setCancelUpcoming] = useState(true);
  const applications = useStore((s) => s.applications);
  const candidates = useStore((s) => s.candidates);
  const jobs = useStore((s) => s.jobs);
  const prompts = useStore((s) => s.prompts);
  const emails = useStore((s) => s.emails);
  const jobOf = (appId: string) => jobs.find((j) => j.id === applications.find((a) => a.id === appId)?.jobId);
  const stageLabel = (to: Stage, appId: string) => jobStageLabel(jobOf(appId), to, lang);

  const candidateOf = (appId: string) => {
    const app = applications.find((a) => a.id === appId);
    return app ? candidates.find((c) => c.id === app.candidateId) : undefined;
  };
  const nameOf = (appId: string) => candidateOf(appId)?.name ?? appId;

  const move = (appId: string, to: Stage | null) => {
    if (!to) return;
    const outcome = handleDrop(appId, to);
    if (outcome === 'needs_note') {
      setCancelUpcoming(true);
      setPending({ appIds: [appId], to });
    } else if (outcome === 'locked') toast(t('pipeline.toast.locked', { name: nameOf(appId) }), 'info');
    else if (outcome === 'forbidden') toast(t('access.move', { stage: stageLabel(to, appId) }), 'error');
  };

  /** Bulk move; `onDone` runs after a confirmed move (e.g. to clear the selection). */
  const moveMany = (appIds: string[], to: Stage, onDone?: () => void) => {
    const movable = appIds.filter((id) => handleDrop(id, to) === 'needs_note');
    if (movable.length === 0) {
      toast(t('pipeline.bulk.none', { stage: stageLabel(to, appIds[0]) }), 'info');
      return;
    }
    setCancelUpcoming(true);
    setPending({ appIds: movable, to, onDone });
    if (movable.length < appIds.length) toast(t('pipeline.bulk.skipped', { n: appIds.length - movable.length }), 'info');
  };

  const appOf = (appId: string) => applications.find((a) => a.id === appId);

  const confirm = (note: string, notify: boolean, code?: RejectCode, schedule?: boolean) => {
    if (!pending) return;
    const { appIds, to, onDone } = pending;
    let moved = 0;
    let mailed = 0;
    const missing = new Set<string>();
    for (const appId of appIds) {
      // The column the card leaves: the email's {{round}} once it has moved.
      const from = appOf(appId)?.stage;
      if (!commitMove(appId, to, note, me(), code, leavesProcess(to) ? cancelUpcoming : undefined)) continue;
      moved++;
      // Each card uses its own job's stage email (Pipeline settings); system emails go out in Vietnamese by default.
      const email = notify ? stageEmail(jobOf(appId), to, appOf(appId)) : undefined;
      const after = useStore.getState().applications.find((a) => a.id === appId);
      if (!email || !after || !candidateOf(appId)?.email?.trim()) continue;
      const vars = from ? stageMoveVars(after, jobOf(appId), from, to, EMAIL_LANG) : undefined;
      // "Automatic" stage emails are the system's; one HR ticked in "ask" mode is theirs.
      const r = trySendTemplate(email.template, appId, me(), EMAIL_LANG, undefined, vars, { auto: email.mode === 'auto' });
      if (r.sent) mailed++;
      r.missing.forEach((v) => missing.add(v));
    }
    // Never an email with a raw {{placeholder}}: it is held back and the user is told which values were missing.
    if (missing.size) toastNotSent([...missing]);
    if (schedule && moved === 1 && appIds.length === 1) setScheduling(appIds[0]);
    if (appIds.length === 1 && moved === 1) {
      const appId = appIds[0];
      const msg = to === 'rejected' ? t('pipeline.toast.rejected', { name: nameOf(appId) }) : t('pipeline.toast.moved', { name: nameOf(appId), stage: stageLabel(to, appId) });
      toast(mailed ? `${msg} ${t('pipeline.toast.mailed')}` : msg);
    } else if (moved > 0) {
      const msg = t('pipeline.bulk.moved', { n: moved, stage: stageLabel(to, appIds[0]) });
      toast(mailed ? `${msg} ${t('pipeline.bulk.mailed', { n: mailed })}` : msg);
    }
    if (moved > 0) onDone?.();
    setPending(null);
  };

  // Offer the email when at least one card in the move has an address and its job sends an email for this stage.
  const canEmail =
    can(currentUser(), 'email.send') && !!pending && pending.appIds.some((id) => !!stageEmail(jobOf(id), pending.to, appOf(id)) && !!candidateOf(id)?.email?.trim());

  const pendingJob = pending ? jobOf(pending.appIds[0]) : undefined;
  const pendingApp = pending ? appOf(pending.appIds[0]) : undefined;
  const pendingEmail = pending ? stageEmail(pendingJob, pending.to, pendingApp) : undefined;
  // One card into an interview-type column: offer to schedule the round right after the move (the invitation goes out
  // from the schedule dialog). Ticked unless the card already has an upcoming round for that stage.
  const canSchedule = !!pending && pending.appIds.length === 1 && isInterviewStage(pending.to) && can(currentUser(), 'interview.schedule');
  const now = localStamp(new Date());
  const hasRound = !!pendingApp && (pendingApp.interviews ?? []).some((iv) => iv.status === 'scheduled' && iv.stage === pending?.to && iv.at >= now);
  const pendingTpl = pendingEmail && prompts.find((p) => p.id === pendingEmail.template);
  // Upcoming rounds the move would cancel: listed for one card, counted for a bulk move.
  const leaving = !!pending && leavesProcess(pending.to);
  const upcomingOf = (appId: string) => {
    const app = appOf(appId);
    return app ? upcomingRounds(app) : [];
  };
  const upcomingLabels = leaving && pending.appIds.length === 1 && pendingApp
    ? upcomingOf(pendingApp.id).map((iv) => `${roundLabel(iv, pendingJob, lang)} · ${interviewTime(iv.at, lang)}`)
    : [];
  const upcomingCount = leaving ? pending.appIds.reduce((n, id) => n + upcomingOf(id).length, 0) : 0;
  // Re-opening rejected candidates needs a reason; warn when they were already sent the rejection email.
  const reopening = !!pending && pending.to !== 'rejected' && pending.appIds.some((id) => appOf(id)?.stage === 'rejected');
  const mailedAt = reopening
    ? emails.filter((e) => pending.appIds.includes(e.applicationId ?? '') && e.templateId === TEMPLATE.rejection).map((e) => e.at).sort().pop()
    : undefined;
  const dialogEl = (
    <MoveDialog
      open={!!pending}
      name={!pending ? '' : pending.appIds.length === 1 ? nameOf(pending.appIds[0]) : t('pipeline.bulk.count', { n: pending.appIds.length })}
      to={pending?.to ?? 'new'}
      canEmail={canEmail}
      emailMode={pendingEmail?.mode}
      emailTemplate={pendingTpl ? templateName(pendingTpl, lang) : undefined}
      canSchedule={canSchedule}
      scheduleDefault={canSchedule && !hasRound}
      upcoming={upcomingLabels}
      upcomingCount={upcomingCount}
      cancelUpcoming={cancelUpcoming}
      onCancelUpcomingChange={setCancelUpcoming}
      reopen={reopening ? { mailedAt } : undefined}
      noEmailRight={!can(currentUser(), 'email.send')}
      onCancel={() => setPending(null)}
      onConfirm={confirm}
    />  );
  // The dialog names the target column the way that job names it.
  const framed = pendingJob ? <JobStageProvider job={pendingJob}>{dialogEl}</JobStageProvider> : dialogEl;
  const scheduleApp = scheduling ? appOf(scheduling) : undefined;
  const scheduleCandidate = scheduling ? candidateOf(scheduling) : undefined;
  const dialog = (
    <>
      {framed}
      {scheduleApp && (
        <InterviewDialog
          open
          app={scheduleApp}
          candidateName={scheduleCandidate?.name ?? ''}
          hasEmail={!!scheduleCandidate?.email?.trim()}
          onClose={() => setScheduling(null)}
        />
      )}
    </>
  );


  return { move, moveMany, dialog };
}
