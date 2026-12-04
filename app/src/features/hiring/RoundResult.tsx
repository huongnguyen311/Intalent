import { useEffect, useState } from 'react';
import { Modal } from '../../components/Modal';
import { toast } from '../../components/Toast';
import { EMAIL_LANG, shortDate, TEMPLATE } from '../../domain/hiring';
import { can } from '../../domain/permissions';
import { jobStageLabel } from '../../domain/pipelineConfig';
import { isBefore, nextStageOf, resultConflict, roundHistory, roundLabel, upcomingRounds } from '../../domain/rounds';
import { isClosedOut } from '../../domain/stages';
import type { Application, Interview, Job, RoundResult, RoundResultChange } from '../../domain/types';
import { userName } from '../../domain/users';
import { formatDateTime } from '../../i18n/dates';
import { useLang, useT } from '../../i18n/i18n';
import { currentUser, me } from '../../store/session';
import { useStore } from '../../store/store';
import { commitMove, handleDrop } from '../pipeline/moves';
import { sendTemplate } from './emailVars';
import { useShowNew } from '../../hooks';
import { BTN_GHOST, BTN_PRIMARY, FIELD, Pill } from './ui';

/** "Đạt" / "Không đạt" pill for a round; the tooltip says who decided and when. */
export function RoundResultBadge({ result }: { result: RoundResult }) {
  const t = useT();
  const users = useStore((s) => s.users);
  const pass = result.outcome === 'pass';
  return (
    <span title={t('round.result.by', { name: userName(users, result.by), date: shortDate(result.at) })} data-testid="round-result">
      <Pill tone={pass ? 'green' : 'red'}>
        <span aria-hidden="true" className="material-symbols-outlined text-[13px]">{pass ? 'check_circle' : 'cancel'}</span>
        {t(pass ? 'round.result.pass' : 'round.result.fail')}
      </Pill>
    </span>
  );
}

/** Compact round history ("Bài test · Đạt · Ngọc · 12/11") for the application drawer header: where the candidate has been and how each round went. */
export function RoundTrail({ app, job }: { app: Application; job?: Job }) {
  const t = useT();
  const [lang] = useLang();
  const users = useStore((s) => s.users);
  const showNew = useShowNew();
  const rounds = roundHistory(app);
  // App-only: the mockup fixture keeps its drawer as designed.
  if (rounds.length === 0 || !showNew) return null;
  const tone = (iv: Interview) =>
    iv.result?.outcome === 'pass' ? 'text-emerald-700 dark:text-emerald-300' : iv.result?.outcome === 'fail' ? 'text-red-600 dark:text-red-300' : 'text-ink-muted';
  return (
    <ol data-testid="round-trail" aria-label={t('round.trail')} className="round-trail mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
      {rounds.map((iv, i) => (
        <li key={iv.id} className="flex items-center gap-1.5">
          {i > 0 && <span aria-hidden="true" className="material-symbols-outlined text-[14px] text-gray-300">chevron_right</span>}
          <span className="rounded-full border border-hairline dark:border-dark-raised px-2 py-0.5">
            <span className="font-semibold text-slate-700 dark:text-gray-200">{roundLabel(iv, job, lang)}</span>
            {' · '}
            <span className={`font-semibold ${tone(iv)}`}>
              {iv.result ? t(iv.result.outcome === 'pass' ? 'round.result.pass' : 'round.result.fail') : t(`interview.status.${iv.status}`)}
            </span>
            <span className="text-ink-muted"> · {iv.interviewers.map((id) => userName(users, id)).join(', ')} · {shortDate(iv.at.slice(0, 10)).slice(0, 5)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

type ChangeProps = {
  open: boolean; app: Application; iv: Interview; onClose: () => void; onSaved: (hint: string | null) => void;
  /** Opens the usual reject flow (Không đạt after the candidate already moved on, and HR chose to reject). */
  onReject?: () => void;
};
type Choice = 'pass' | 'fail' | 'clear';
/** Đạt → Không đạt while the candidate is already past the round: HR decides what happens to the card. */
type FollowUp = 'back' | 'reject' | 'record';

/** Panel members of the round who have not sent a scorecard yet. */
export function pendingScorecards(iv: Interview): string[] {
  return iv.interviewers.filter((u) => !iv.scorecards.some((c) => c.by === u));
}

/** "Còn N người chưa nộp scorecard": recording a result is still allowed, HR is only warned. */
function PendingScorecards({ iv }: { iv: Interview }) {
  const t = useT();
  const users = useStore((s) => s.users);
  const owed = pendingScorecards(iv);
  if (!owed.length) return null;
  return (
    <p role="alert" data-testid="pending-scorecards" className="rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 px-3 py-2 text-xs">
      {t('round.pendingScorecards', { n: owed.length, who: owed.map((u) => userName(users, u)).join(', ') })}
    </p>
  );
}

/**
 * "Đổi kết quả": switch a recorded round result to the other outcome or clear it, with a required reason. Only the
 * result changes (no move, no un-reject, no email); `onSaved` gets a hint when the card now disagrees with it.
 */
export function RoundChangeDialog({ open, app, iv, onClose, onSaved, onReject }: ChangeProps) {
  const t = useT();
  const [lang] = useLang();
  const job = useStore((s) => s.jobs.find((j) => j.id === app.jobId));
  const applications = useStore((s) => s.applications);
  const emails = useStore((s) => s.emails);
  const current = iv.result?.outcome;
  const [choice, setChoice] = useState<Choice>(current === 'pass' ? 'fail' : 'pass');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [follow, setFollow] = useState<FollowUp>('record');
  const [cancelLater, setCancelLater] = useState(true);
  useEffect(() => {
    if (!open) return;
    setChoice(current === 'pass' ? 'fail' : 'pass');
    setReason('');
    setTried(false);
    setFollow('record');
    setCancelLater(true);
  }, [open, current]);
  const round = roundLabel(iv, job, lang);
  const missing = !reason.trim();
  // Đạt → Không đạt when the card already sits in a later column: offer to move it back, reject, or only record.
  const jobApps = job ? applications.filter((a) => a.jobId === job.id) : [];
  const movedOn = !!job && !!iv.stage && !isClosedOut(app.stage) && isBefore(job, iv.stage, app.stage, jobApps);
  const asks = current === 'pass' && choice === 'fail' && movedOn;
  // The "round passed" email the candidate already got for this round, if any.
  const passMail = emails.filter((e) => e.applicationId === app.id && e.templateId === TEMPLATE.roundPassed && (!e.interviewId || e.interviewId === iv.id)).map((e) => e.at).sort().pop();
  // Rounds of later columns still on the calendar (cancelled with the card when it goes back or is rejected).
  const later = asks ? upcomingRounds(app).filter((x) => x.id !== iv.id && (!x.stage || (job && iv.stage && isBefore(job, iv.stage, x.stage, jobApps)))) : [];

  const confirm = () => {
    setTried(true);
    if (missing) return;
    const outcome = choice === 'clear' ? undefined : choice;
    if (!useStore.getState().changeRoundResult(app.id, iv.id, outcome, me(), reason)) return;
    if (asks && follow !== 'record') {
      if (cancelLater) for (const x of later) useStore.getState().cancelInterview(app.id, x.id, me());
      if (follow === 'back' && iv.stage) {
        if (commitMove(app.id, iv.stage, t('round.change.backNote', { round, reason: reason.trim() }), me())) toast(t('round.toast.movedBack', { stage: jobStageLabel(job, iv.stage, lang) }));
        onClose();
        return;
      }
      onClose();
      onReject?.();
      return;
    }
    const stage = useStore.getState().applications.find((a) => a.id === app.id)?.stage ?? app.stage;
    const conflict = resultConflict(stage, outcome);
    toast(t('round.change.toast', { round }));
    onSaved(conflict === 'active' ? t('round.change.hintActive', { stage: jobStageLabel(job, stage, lang) }) : conflict === 'rejected' ? t('round.change.hintRejected') : null);
    onClose();
  };

  const options: { key: Choice; label: string }[] = [
    { key: 'pass', label: t('round.result.pass') },
    { key: 'fail', label: t('round.result.fail') },
    { key: 'clear', label: t('round.change.clear') },
  ];
  return (
    <Modal
      open={open}
      title={t('round.change.title', { round })}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={BTN_GHOST}>{t('common.cancel')}</button>
          <button onClick={confirm} className={BTN_PRIMARY}>{t('round.change.confirm')}</button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {iv.result && (
          <p className="text-sm flex items-center gap-2">
            <span className="text-ink-muted">{t('round.change.current')}:</span>
            <RoundResultBadge result={iv.result} />
          </p>
        )}
        <fieldset>
          <legend className="text-xs font-semibold text-ink-muted mb-1.5">{t('round.change.to')}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {options.map((o) => (
              <label key={o.key} className={`flex items-center gap-2 text-sm ${o.key === current ? 'text-ink-muted' : 'cursor-pointer'}`}>
                <input
                  type="radio"
                  name="round-change"
                  value={o.key}
                  checked={choice === o.key}
                  disabled={o.key === current}
                  onChange={() => setChoice(o.key)}
                  className="border-gray-300 text-primary focus:ring-primary"
                />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1">
          <label htmlFor="round-change-reason" className="text-xs font-semibold text-ink-muted">{t('round.change.reason')}</label>
          <textarea
            id="round-change-reason"
            rows={3}
            className={FIELD}
            placeholder={t('round.change.reasonPlaceholder')}
            value={reason}
            aria-invalid={tried && missing}
            onChange={(e) => setReason(e.target.value)}
          />
          {tried && missing && <p role="alert" className="text-xs text-red-600">{t('round.change.reasonRequired')}</p>}
        </div>
        {asks ? (
          <fieldset data-testid="round-change-follow">
            <legend className="text-xs font-semibold text-ink-muted mb-1.5">{t('round.change.follow', { stage: jobStageLabel(job, app.stage, lang) })}</legend>
            <div className="flex flex-col gap-2">
              {(['back', 'reject', 'record'] as const).map((k) => (
                <label key={k} className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="radio" name="round-change-follow" value={k} checked={follow === k} onChange={() => setFollow(k)} className="mt-0.5 border-gray-300 text-primary focus:ring-primary" />
                  <span>{t(`round.change.follow.${k}`, { round, stage: jobStageLabel(job, app.stage, lang) })}</span>
                </label>
              ))}
            </div>
            {follow !== 'record' && later.length > 0 && (
              <label className="mt-2 flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={cancelLater} onChange={(e) => setCancelLater(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
                {t('round.change.cancelLater', { n: later.length })}
              </label>
            )}
            {passMail && (
              <p role="alert" className="mt-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 px-3 py-2 text-xs">
                {t('round.change.passMailed', { date: shortDate(passMail.slice(0, 10)) })}
              </p>
            )}
          </fieldset>
        ) : (
          <p className="text-xs text-ink-muted">{t('round.change.noSideEffects')}</p>
        )}
      </div>
    </Modal>
  );
}

type PassProps = { open: boolean; app: Application; iv: Interview; candidateEmail?: string; onClose: () => void };

/**
 * "Đạt": records the pass, then (both ticked by default) moves the card to the next column of the job's pipeline and
 * emails the candidate the "round passed" template. A move the user may not make (Hiring Managers: one step only) is not offered.
 */
export function RoundPassDialog({ open, app, iv, candidateEmail, onClose }: PassProps) {
  const t = useT();
  const [lang] = useLang();
  const job = useStore((s) => s.jobs.find((j) => j.id === app.jobId));
  const applications = useStore((s) => s.applications);
  const [note, setNote] = useState('');
  const [move, setMove] = useState(true);
  const [mail, setMail] = useState(true);
  // The column after the round's stage (or the card's own stage for a free-text round), as this job orders them.
  const next = job ? nextStageOf(job, iv.stage ?? app.stage, applications.filter((a) => a.jobId === job.id)) : undefined;
  const canMove = !!next && next !== app.stage && handleDrop(app.id, next) === 'needs_note';
  const canMail = !!candidateEmail?.trim() && can(currentUser(), 'email.send');
  useEffect(() => {
    if (!open) return;
    setNote('');
    setMove(true);
    setMail(true);
  }, [open]);

  const confirm = () => {
    const s = useStore.getState();
    if (!s.setRoundResult(app.id, iv.id, 'pass', me(), note)) return;
    const round = roundLabel(iv, job, lang);
    const moved = canMove && move && commitMove(app.id, next!, note.trim() || t('round.pass.moveNote', { round }), me());
    const fresh = useStore.getState().applications.find((a) => a.id === app.id)?.interviews?.find((x) => x.id === iv.id) ?? iv;
    const mailed = canMail && mail && sendTemplate(TEMPLATE.roundPassed, app.id, me(), EMAIL_LANG, fresh);
    toast([t('round.toast.passed', { round }), moved ? t('round.toast.moved', { stage: jobStageLabel(job, next!, lang) }) : '', mailed ? t('pipeline.toast.mailed') : ''].filter(Boolean).join(' '));
    onClose();
  };

  return (
    <Modal
      open={open}
      title={t('round.pass.title', { round: roundLabel(iv, job, lang) })}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={BTN_GHOST}>{t('common.cancel')}</button>
          <button onClick={confirm} className={BTN_PRIMARY}>{t('round.pass.confirm')}</button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <PendingScorecards iv={iv} />
        <textarea aria-label={t('round.note')} rows={2} className={FIELD} placeholder={t('round.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />
        {canMove && (
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
            {t('round.pass.move', { stage: jobStageLabel(job, next!, lang) })}
          </label>
        )}
        <label className={`flex items-center gap-2 text-sm ${canMail ? 'cursor-pointer' : 'text-ink-muted'}`}>
          <input type="checkbox" checked={canMail && mail} disabled={!canMail} onChange={(e) => setMail(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
          {t(canMail ? 'round.pass.mail' : 'round.pass.noMail')}
        </label>
      </div>
    </Modal>
  );
}

/** "Lịch sử đổi kết quả": a closed disclosure under a round listing each correction (old → new, who, when, why). */
export function RoundResultHistory({ changes }: { changes?: RoundResultChange[] }) {
  const t = useT();
  const [lang] = useLang();
  const users = useStore((s) => s.users);
  if (!changes?.length) return null;
  const word = (o?: 'pass' | 'fail') => t(o === 'pass' ? 'round.result.pass' : o === 'fail' ? 'round.result.fail' : 'round.history.cleared');
  return (
    <details data-testid="round-result-history" className="mt-1.5 text-xs group">
      <summary className="cursor-pointer select-none text-ink-muted hover:text-ink dark:hover:text-white inline-flex items-center gap-1">
        <span aria-hidden="true" className="material-symbols-outlined text-[14px]">history</span>
        {t('round.history.title')} ({changes.length})
      </summary>
      <ol className="mt-1 ml-5 space-y-1 list-disc">
        {[...changes].reverse().map((c) => (
          <li key={`${c.at}-${c.by}`}>
            <span className="font-semibold text-slate-700 dark:text-gray-200">
              {t('round.history.line', { from: word(c.from), to: word(c.outcome), name: userName(users, c.by), date: formatDateTime(c.at, lang) })}
            </span>
            <span className="block text-ink-muted">{t('round.history.reason', { reason: c.reason })}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

type FailProps = { open: boolean; app: Application; iv: Interview; onClose: () => void; onReject: () => void };

/**
 * "Không đạt": either reject the candidate (default; continues to the usual reject dialog, the result is recorded once
 * the rejection is confirmed) or only record the result and keep the candidate where they are as a backup.
 */
export function RoundFailDialog({ open, app, iv, onClose, onReject }: FailProps) {
  const t = useT();
  const [lang] = useLang();
  const job = useStore((s) => s.jobs.find((j) => j.id === app.jobId));
  const [choice, setChoice] = useState<'reject' | 'keep'>('reject');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!open) return;
    setChoice('reject');
    setNote('');
  }, [open]);
  const round = roundLabel(iv, job, lang);
  const stage = jobStageLabel(job, app.stage, lang);
  const canReject = handleDrop(app.id, 'rejected') === 'needs_note';
  const keep = choice === 'keep' || !canReject;

  const confirm = () => {
    if (!keep) {
      onClose();
      onReject();
      return;
    }
    if (!useStore.getState().setRoundResult(app.id, iv.id, 'fail', me(), note)) return;
    toast(t('round.toast.failedKept', { round, stage }));
    onClose();
  };

  const options = [
    ...(canReject ? [{ key: 'reject' as const, label: t('round.fail.reject'), hint: t('round.fail.rejectHint') }] : []),
    { key: 'keep' as const, label: t('round.fail.keep'), hint: t('round.fail.keepHint', { stage }) },
  ];
  return (
    <Modal
      open={open}
      title={t('round.fail.title', { round })}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={BTN_GHOST}>{t('common.cancel')}</button>
          <button onClick={confirm} className={keep ? BTN_PRIMARY : 'px-4 py-2 text-sm font-medium text-white rounded-lg shadow-sm bg-red-500 hover:bg-red-600'}>
            {t(keep ? 'round.fail.confirmKeep' : 'round.fail.continue')}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <PendingScorecards iv={iv} />
        <fieldset>
          <legend className="text-xs font-semibold text-ink-muted mb-1.5">{t('round.fail.what')}</legend>
          <div className="flex flex-col gap-2">
            {options.map((o) => (
              <label key={o.key} className="flex items-start gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="round-fail"
                  value={o.key}
                  checked={(keep ? 'keep' : 'reject') === o.key}
                  onChange={() => setChoice(o.key)}
                  className="mt-0.5 border-gray-300 text-primary focus:ring-primary"
                />
                <span>
                  <span className="font-semibold">{o.label}</span>
                  <span className="block text-xs text-ink-muted">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {keep && (
          <textarea aria-label={t('round.note')} rows={2} className={FIELD} placeholder={t('round.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />
        )}
      </div>
    </Modal>
  );
}
