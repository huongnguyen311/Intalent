import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../components/Modal';
import { toast } from '../../components/Toast';
import { EMAIL_LANG, fillTemplate, interviewTime, missingVars, nextInterview, templateName } from '../../domain/hiring';
import { useShowNew } from '../../hooks';
import type { Interview, Lang, SentEmail } from '../../domain/types';
import { useLang, useT } from '../../i18n/i18n';
import { me } from '../../store/session';
import { useStore } from '../../store/store';
import { fullDate } from '../jds/format';
import { emailVars, renderTemplate, varList } from './emailVars';
import { BTN_GHOST, BTN_PRIMARY, FIELD, Field } from './ui';

type Props = {
  open: boolean;
  candidateId: string;
  /** When given, the email is filed under this application and job/stage/interview/offer values fill the template. */
  applicationId?: string;
  templateId?: string;
  interview?: Interview;
  /** Placeholder values only the caller knows (e.g. `oldTime` on a reschedule); override the computed ones. */
  vars?: Record<string, string>;
  /** Overrides the default "Send email" title, e.g. "Send offer". */
  title?: string;
  onClose: () => void;
  onSent?: (email: SentEmail) => void;
};

/** Pick an email template, review the filled-in text, then send (simulated: logged, not delivered). */
export function EmailComposer({ open, candidateId, applicationId, templateId, interview, vars, title, onClose, onSent }: Props) {
  const t = useT();
  const [uiLang] = useLang();
  const showNew = useShowNew();
  // The email's language, switchable per email. It starts in the UI language (candidates and jobs carry no language
  // of their own); the mockup fixture keeps the old Vietnamese default.
  const startLang: Lang = showNew ? uiLang : EMAIL_LANG;
  const [lang, setLang] = useState<Lang>(startLang);
  // App-only: read the message the way the candidate gets it.
  const [preview, setPreview] = useState(false);
  // Language waiting for the user to confirm, because switching would replace their edits.
  const [askLang, setAskLang] = useState<Lang | null>(null);
  const prompts = useStore((s) => s.prompts);
  const candidate = useStore((s) => s.candidates.find((c) => c.id === candidateId));
  const app = useStore((s) => s.applications.find((a) => a.id === applicationId));
  const job = useStore((s) => s.jobs.find((j) => j.id === app?.jobId));
  const templates = useMemo(() => prompts.filter((p) => p.id.startsWith('email-')), [prompts]);
  const emails = useStore((s) => s.emails);
  const [tpl, setTpl] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  // What the last fill wrote, to tell the user's edits apart from the template text.
  const [filled, setFilled] = useState({ subject: '', body: '' });

  const fill = (id: string, inLang: Lang = lang) => {
    setTpl(id);
    setAskLang(null);
    const picked = templates.find((p) => p.id === id);
    const next = !picked || !candidate
      ? { subject: job ? job.title : '', body: '' }
      : (({ subject, body }) => ({ subject, body }))(renderTemplate(picked, candidate, inLang, app, job, interview, vars));
    setSubject(next.subject);
    setBody(next.body);
    setFilled(next);
  };

  const edited = subject !== filled.subject || body !== filled.body;
  /** Switching language reloads the template in that language; with edits, it asks first. */
  const switchLang = (next: Lang) => {
    if (next === lang) return;
    if (tpl && edited) {
      setAskLang(next);
      return;
    }
    setLang(next);
    if (tpl) fill(tpl, next);
  };
  const confirmSwitch = () => {
    if (!askLang) return;
    setLang(askLang);
    fill(tpl, askLang);
  };

  useEffect(() => {
    if (!open) return;
    setLang(startLang);
    setPreview(false);
    fill(templateId ?? '', startLang);
    // Refill only when the dialog opens; edits in between are the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!candidate) return null;
  const to = candidate.email?.trim();
  // Placeholders nothing could fill (e.g. {{time}} with no interview yet): Send stays off until they are replaced.
  const missing = missingVars(subject, body);
  const subjectMissing = missingVars(subject).length > 0;
  const bodyMissing = missingVars(body).length > 0;
  const MISSING = '!border-red-500 focus:!ring-red-500';
  // This template already went out for the upcoming round (e.g. the invitation ticked when scheduling): warn before a duplicate.
  const round = app ? interview ?? nextInterview(app) : undefined;
  const already = tpl && round
    ? emails.find((e) => e.applicationId === app?.id && e.templateId === tpl && e.interviewId === round.id)
    : undefined;

  const send = () => {
    const sent = useStore.getState().sendEmail(
      { candidateId, applicationId, ...(tpl ? { templateId: tpl } : {}), subject, body },
      me(),
    );
    if (!sent) return;
    toast(t('email.toast.sent', { to: sent.to }));
    onSent?.(sent);
    onClose();
  };

  return (
    <Modal
      open={open}
      wide
      title={title ?? t('email.title')}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={BTN_GHOST}>{t('common.cancel')}</button>
          <button onClick={send} disabled={!to || !subject.trim() || !body.trim() || missing.length > 0} className={BTN_PRIMARY}>
            {t('email.send')}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-xs text-ink-muted">
          {t('email.to')}: <span className="font-semibold text-ink dark:text-white">{to ? `${candidate.name} <${to}>` : candidate.name}</span>
        </div>
        {!to && <p className="rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 px-3 py-2">{t('email.noAddress')}</p>}
        <div className="flex items-end gap-3">
          <div className="flex-1 min-w-0">
            <Field id="email-template" label={t('email.template')}>
              <select id="email-template" className={FIELD} value={tpl} onChange={(e) => fill(e.target.value)}>
                <option value="">{t('email.blank')}</option>
                {templates.map((p) => <option key={p.id} value={p.id}>{templateName(p, uiLang)}</option>)}
              </select>
            </Field>
          </div>
          <div role="group" aria-label={t('email.lang')} className="flex shrink-0 rounded-lg border border-line dark:border-dark-line overflow-hidden">
            {(['vi', 'en'] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lang === l}
                title={t(`email.lang.${l}`)}
                onClick={() => switchLang(l)}
                className={`h-9 px-3 text-xs font-bold transition-colors ${lang === l ? 'bg-primary text-white' : 'text-ink-muted hover:text-primary'}`}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        {askLang && (
          <div role="alert" className="rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 px-3 py-2 flex items-center gap-2 flex-wrap">
            <span className="flex-1 min-w-0">{t('email.lang.confirm', { lang: t(`email.lang.${askLang}`) })}</span>
            <button type="button" onClick={() => setAskLang(null)} className={BTN_GHOST}>{t('email.lang.keep')}</button>
            <button type="button" onClick={confirmSwitch} className={BTN_PRIMARY}>{t('email.lang.replace')}</button>
          </div>
        )}
        <Field id="email-subject" label={t('email.subject')}>
          <input id="email-subject" aria-invalid={subjectMissing || undefined} className={`${FIELD} ${subjectMissing ? MISSING : ''}`} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        {showNew ? (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="email-body" className="text-xs font-semibold text-ink-muted">{t('email.body')}</label>
              <button
                type="button"
                aria-pressed={preview}
                onClick={() => setPreview((p) => !p)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{preview ? 'edit' : 'visibility'}</span>
                {t(preview ? 'email.preview.edit' : 'email.preview')}
              </button>
            </div>
            {preview ? (
              <EmailPreview
                to={to ? `${candidate.name} <${to}>` : candidate.name}
                subject={fillTemplate(subject, emailVars(candidate, lang, app, job, interview, vars))}
                body={fillTemplate(body, emailVars(candidate, lang, app, job, interview, vars))}
              />
            ) : (
              <textarea id="email-body" rows={10} aria-invalid={bodyMissing || undefined} className={`${FIELD} text-sm leading-relaxed ${bodyMissing ? MISSING : ''}`} value={body} onChange={(e) => setBody(e.target.value)} />
            )}
          </div>
        ) : (
          <Field id="email-body" label={t('email.body')}>
            <textarea id="email-body" rows={10} aria-invalid={bodyMissing || undefined} className={`${FIELD} font-mono text-[13px] ${bodyMissing ? MISSING : ''}`} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
        )}
        {already && round && (
          <p role="alert" className="rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 px-3 py-2 flex items-start gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">warning</span>
            <span>{t('email.duplicateWarn', { date: fullDate(already.at), time: interviewTime(round.at, uiLang) })}</span>
          </p>
        )}
        {missing.length > 0 && (
          <p role="alert" data-testid="email-missing" className="rounded-lg bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 px-3 py-2 text-xs flex items-start gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">error</span>
            <span>{t('email.missingVars', { vars: varList(missing) })}</span>
          </p>
        )}
        <p className="text-xs text-ink-muted">{t('email.simulated')}</p>
      </div>
    </Modal>
  );
}

/** The email as the candidate sees it: header lines, then the text with its line breaks; unfilled `{{…}}` stand out. */
function EmailPreview({ to, subject, body }: { to: string; subject: string; body: string }) {
  const t = useT();
  const mark = (text: string) =>
    text.split(/(\{\{\w+\}\})/g).map((part, i) =>
      /^\{\{\w+\}\}$/.test(part)
        ? <mark key={i} className="rounded bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300 px-0.5">{part}</mark>
        : part,
    );
  return (
    <div data-testid="email-preview" className="rounded-xl border border-line dark:border-dark-line bg-white dark:bg-dark-surface">
      <div className="px-4 py-2 border-b border-line dark:border-dark-line text-xs text-ink-muted flex flex-col gap-0.5">
        <span>{t('email.to')}: <span className="text-ink dark:text-white">{to}</span></span>
        <span>{t('email.subject')}: <span className="font-semibold text-ink dark:text-white">{mark(subject)}</span></span>
      </div>
      <div className="px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words text-ink dark:text-gray-100 max-h-80 overflow-y-auto custom-scrollbar">
        {body.trim() ? mark(body) : <span className="text-ink-muted">{t('email.preview.empty')}</span>}
      </div>
    </div>
  );
}
