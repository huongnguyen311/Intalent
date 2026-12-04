import { toast } from '../../components/Toast';
import { fillTemplate, formatMoney, interviewTime, missingVars, nextInterview, shortDate, templateSubject, templateText } from '../../domain/hiring';
import { jobStageLabel } from '../../domain/pipelineConfig';
import { nextStageOf, roundLabel } from '../../domain/rounds';
import { translate } from '../../i18n/translate';
import type { Application, Candidate, Interview, Job, Lang, Prompt, Stage } from '../../domain/types';
import { useStore } from '../../store/store';

/**
 * Values for the `{{…}}` placeholders in email templates, written in the email's language `lang`.
 * `interview` overrides the next scheduled one; `extra` adds or overrides values only the caller knows.
 */
export function emailVars(
  candidate: Candidate,
  lang: Lang,
  app?: Application,
  job?: Job,
  interview?: Interview,
  extra: Record<string, string> = {},
): Record<string, string> {
  const iv = interview ?? (app ? nextInterview(app) : undefined);
  const offer = app?.offer;
  return {
    name: candidate.name,
    job: job?.title ?? '',
    // The job's own column name ("Phỏng vấn chuyên môn"), not the standard label.
    stage: app ? jobStageLabel(job, app.stage, lang) : '',
    time: iv ? interviewTime(iv.at, lang) : '',
    // Round emails (reschedule, thanks, round passed): the round, its time before the last reschedule, and what follows it.
    round: iv ? roundLabel(iv, job, lang) : '',
    oldTime: iv?.rescheduledFrom ? interviewTime(iv.rescheduledFrom, lang) : '',
    nextStep: nextStepOf(lang, app, job, iv),
    // An interview without a room/link yet still reads naturally in the invitation.
    place: iv ? iv.place || translate(lang, 'interview.placeTbc', { mode: translate(lang, `interview.mode.${iv.mode}`) }) : '',
    salary: offer ? formatMoney(offer.salary, offer.currency) : '',
    startDate: offer ? shortDate(offer.startDate) : '',
    validUntil: offer ? shortDate(offer.validUntil) : '',
    // Where the candidate signs in to accept or decline an offer and follow their applications.
    portalLink: `${typeof window === 'undefined' ? '' : window.location.origin}/careers/login`,
    ...extra,
  };
}

/** Label of the column after the round's stage (or the card's stage) in the job's pipeline. */
function nextStepOf(lang: Lang, app?: Application, job?: Job, iv?: Interview): string {
  const from = iv?.stage ?? app?.stage;
  if (!from || !job) return '';
  const next = nextStageOf(job, from);
  return next ? jobStageLabel(job, next, lang) : '';
}

/**
 * {{round}} / {{nextStep}} for an email sent with a stage move: the round is the column being left (its latest round's
 * name when one was held for it, else the job's label for the column) and the next step is the column moved to.
 * The card has already moved when the email is written, so its own stage / next round would name the wrong round.
 */
export function stageMoveVars(app: Pick<Application, 'interviews'>, job: Job | undefined, from: Stage, to: Stage, lang: Lang): Record<string, string> {
  const held = (app.interviews ?? [])
    .filter((iv) => iv.stage === from && iv.status !== 'cancelled')
    .sort((a, b) => a.at.localeCompare(b.at))
    .pop();
  return { round: held ? roundLabel(held, job, lang) : jobStageLabel(job, from, lang), nextStep: jobStageLabel(job, to, lang) };
}

/** A template filled for one application: subject and body in `lang`, plus the placeholders nothing could fill. */
export function renderTemplate(
  tpl: Pick<Prompt, 'name' | 'subject' | 'subjectVi' | 'text' | 'textVi'>, candidate: Candidate, lang: Lang,
  app?: Application, job?: Job, interview?: Interview, extra?: Record<string, string>,
): { subject: string; body: string; missing: string[] } {
  const vars = emailVars(candidate, lang, app, job, interview, extra);
  const subject = fillTemplate(templateSubject(tpl, lang), vars);
  const body = fillTemplate(templateText(tpl, lang), vars);
  return { subject, body, missing: missingVars(subject, body) };
}

export type SendResult = { sent: boolean; missing: string[] };

/** How a template email went out: `auto` = the system sent it by itself (stage-move "Automatic" mode), else `by` sent it. */
export type SendOptions = { auto?: boolean };

/**
 * Sends a template straight away (no composer), e.g. "notify candidate" on a stage move or the invitation ticked in
 * the schedule dialog. Logged as sent by `by` (manual) unless `opts.auto`: only sends nobody chose (stage-move
 * "Automatic" mode) are marked as sent by the system.
 * `lang` is the email's language: system emails pass EMAIL_LANG (Vietnamese). `extra` overrides placeholder values.
 * Nothing goes out when a placeholder stays unfilled (e.g. {{time}} with no interview): `missing` lists them.
 */
export function trySendTemplate(
  templateId: string, appId: string, by: string, lang: Lang, interview?: Interview, extra?: Record<string, string>, opts: SendOptions = {},
): SendResult {
  const s = useStore.getState();
  const app = s.applications.find((a) => a.id === appId);
  const candidate = app && s.candidates.find((c) => c.id === app.candidateId);
  const job = app && s.jobs.find((j) => j.id === app.jobId);
  const tpl = s.prompts.find((p) => p.id === templateId);
  if (!app || !candidate || !tpl) return { sent: false, missing: [] };
  const { subject, body, missing } = renderTemplate(tpl, candidate, lang, app, job, interview, extra);
  if (missing.length) return { sent: false, missing };
  const sent = !!s.sendEmail({
    candidateId: candidate.id, applicationId: app.id, templateId, ...(interview ? { interviewId: interview.id } : {}), ...(opts.auto ? { auto: true } : {}),
    subject, body,
  }, by);
  return { sent, missing: [] };
}

/** "{{time}}, {{place}}" for a "not sent" message. */
export const varList = (missing: string[]) => missing.map((v) => `{{${v}}}`).join(', ');

/** Tells the user (in the UI language) that an automatic email was held back for unfilled placeholders. */
export function toastNotSent(missing: string[]): void {
  toast(translate(useStore.getState().ui.lang, 'email.notSent', { vars: varList(missing) }), 'error');
}

/**
 * Same as trySendTemplate; when placeholders are missing it says so in a toast. Returns whether the email went out
 * (false also when the template is missing or the candidate has no email).
 */
export function sendTemplate(
  templateId: string, appId: string, by: string, lang: Lang, interview?: Interview, extra?: Record<string, string>, opts?: SendOptions,
): boolean {
  const r = trySendTemplate(templateId, appId, by, lang, interview, extra, opts);
  if (r.missing.length) toastNotSent(r.missing);
  return r.sent;
}
