import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { interviewTime } from '../../domain/hiring';
import { interviewIcs, scorecardLink } from '../../domain/panelMail';
import type { Application, Interview, PanelMail } from '../../domain/types';
import { userName } from '../../domain/users';
import { formatDateTime } from '../../i18n/dates';
import { useLang, useT } from '../../i18n/i18n';
import { useStore } from '../../store/store';
import { BTN_GHOST } from './ui';

const ICON: Record<PanelMail['kind'], string> = {
  invite: 'event_available', update: 'edit_calendar', cancel: 'event_busy', reminder: 'alarm', scorecard: 'rate_review',
};

/**
 * What the panel received for this round (simulated), oldest first: the invitation with its calendar file (.ics),
 * reschedules and cancellation, the reminder 24 hours before, and the scorecard reminder 24 hours after. Each email
 * opens to its content; the calendar emails also download the same .ics.
 */
export function PanelMailNote({ app, iv, roundName }: { app: Application; iv: Interview; roundName: string }) {
  const t = useT();
  const [lang] = useLang();
  const users = useStore((s) => s.users);
  const candidate = useStore((s) => s.candidates.find((c) => c.id === app.candidateId));
  const job = useStore((s) => s.jobs.find((j) => j.id === app.jobId));
  const [open, setOpen] = useState<PanelMail | null>(null);
  const mails = iv.panelMail ?? [];
  if (!mails.length) return null;
  const when = interviewTime(iv.at, lang);
  const link = scorecardLink(typeof window === 'undefined' ? '' : window.location.origin, app.id, iv.id);
  const vars = { round: roundName, name: candidate?.name ?? '', job: job?.title ?? '' };
  const subjectOf = (m: PanelMail) => t(`panelMail.subject.${m.kind}` as const, vars);
  const linesOf = (m: PanelMail) => [
    ...(m.kind === 'reminder' ? [t('panelMail.line.reminder')] : m.kind === 'scorecard' ? [t('panelMail.line.scorecardDue')] : []),
    t('panelMail.line.candidate', { name: candidate?.name ?? '' }),
    t('panelMail.line.job', { job: job?.title ?? '' }),
    t('panelMail.line.round', { round: roundName }),
    t('panelMail.line.when', { when }),
    ...(m.kind === 'scorecard' ? [] : [t('panelMail.line.where', { where: iv.place || t(`interview.mode.${iv.mode}`) })]),
    ...(m.kind === 'cancel' ? [] : [t('panelMail.line.scorecard', { link })]),
  ];
  const hasIcs = (m: PanelMail) => m.kind === 'invite' || m.kind === 'update' || m.kind === 'cancel';
  const download = (m: PanelMail) => {
    const ics = interviewIcs(iv, { title: subjectOf(m), description: linesOf(m).join('\n') });
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${roundName.replace(/[^\p{L}\p{N}]+/gu, '-')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div data-testid="panel-mail" className="mt-1.5 text-xs text-ink-muted">
      <ul className="space-y-0.5">
        {mails.map((m, i) => (
          <li key={`${m.kind}-${m.at}-${i}`} data-testid={`panel-mail-${m.kind}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="material-symbols-outlined text-[14px]">{ICON[m.kind]}</span>
              {t(`panelMail.sent.${m.kind}` as const, { n: m.to.length, who: m.to.map((u) => userName(users, u)).join(', '), time: formatDateTime(m.at) })}
            </span>
            <button type="button" onClick={() => setOpen(m)} className="font-semibold text-primary hover:underline">{t('panelMail.view')}</button>
          </li>
        ))}
      </ul>
      <Modal
        open={!!open}
        title={t('panelMail.title')}
        onClose={() => setOpen(null)}
        footer={
          <>
            {open && hasIcs(open) && (
              <button type="button" onClick={() => download(open)} className={BTN_GHOST}>
                <span aria-hidden="true" className="material-symbols-outlined text-[16px] align-[-3px] mr-1">calendar_add_on</span>{t('panelMail.ics')}
              </button>
            )}
            <button type="button" onClick={() => setOpen(null)} className={BTN_GHOST}>{t('common.cancel')}</button>
          </>
        }
      >
        {open && (
          <dl className="text-sm space-y-2">
            <div><dt className="text-xs text-ink-muted">{t('panelMail.to')}</dt><dd>{open.to.map((u) => userName(users, u)).join(', ')}</dd></div>
            <div><dt className="text-xs text-ink-muted">{t('panelMail.sentAt')}</dt><dd>{formatDateTime(open.at)}</dd></div>
            <div><dt className="text-xs text-ink-muted">{t('panelMail.subject')}</dt><dd className="font-semibold">{subjectOf(open)}</dd></div>
            <div>
              <dt className="text-xs text-ink-muted">{t('panelMail.body')}</dt>
              <dd className="whitespace-pre-wrap break-words">{linesOf(open).join('\n')}</dd>
            </div>
            {hasIcs(open) && <div><dt className="text-xs text-ink-muted">{t('panelMail.attachment')}</dt><dd>{t('panelMail.attachment.ics')}</dd></div>}
            {(open.kind === 'invite' || open.kind === 'update') && <p className="text-xs text-ink-muted">{t('panelMail.reminders')}</p>}
          </dl>
        )}
      </Modal>
    </div>
  );
}
