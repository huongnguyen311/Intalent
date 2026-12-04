import { normalizeRole } from './permissions';
import type { Application, Currency, Interview, Job, Lang, Prompt, Scorecard, Stage, StageEmail, User } from './types';
import { CUSTOM_STAGES } from './stages';
import { averageOf } from './scorecard';

/** Name of the internal onboarding tool hires are handed to (placeholder until it has a product name). */
/** Hand-off goes to the HRM (onboarding) via API; until that API is live, the dialog offers the same package as files. */
export const HANDOFF_TARGET = 'HRM';

/** Email template ids (the `email-` prefixed prompts in the store). */
export const TEMPLATE = {
  received: 'email-application-received',
  interview: 'email-interview-invite',
  offer: 'email-offer',
  rejection: 'email-rejection',
  update: 'email-stage-update',
  reschedule: 'email-interview-reschedule',
  thanks: 'email-interview-thanks',
  roundPassed: 'email-round-passed',
  cancelled: 'email-interview-cancelled',
} as const;

/** Language of emails the system writes to candidates (InApps hires mostly in Vietnam); the composer can switch per email. */
export const EMAIL_LANG: Lang = 'vi';

/** Templates that need an interview (time, place): sent from scheduling / rescheduling, never on a stage move. */
export const INTERVIEW_TEMPLATES: readonly string[] = [TEMPLATE.interview, TEMPLATE.reschedule, TEMPLATE.cancelled];

/** Stages that offer the "application update" email by default: screening and the interview rounds. */
const UPDATE_STAGES: Stage[] = ['screening', 'interview', 'assessment', 'final_interview', ...CUSTOM_STAGES];

/**
 * Default template suggested when a card moves to a stage; stages without one send nothing by default.
 * Offer suggests the offer letter (it falls back to the update when the card has no offer yet, see stageEmail).
 */
export function stageTemplate(stage: Stage): string | undefined {
  if (stage === 'rejected') return TEMPLATE.rejection;
  if (stage === 'offer') return TEMPLATE.offer;
  if (UPDATE_STAGES.includes(stage)) return TEMPLATE.update;
  return undefined;
}

/**
 * The email a job sends when a card enters `stage`: its own setting (Pipeline settings), else the default template in
 * `ask` mode. Undefined when the stage sends nothing.
 * - A saved setting pointing at the interview invitation / reschedule (they need an interview, which a move does not
 *   create) reads as the application update in `ask` mode; the invitation goes out from the schedule dialog.
 * - With `app`, the offer letter falls back to the update while the card has no (live) offer to fill it.
 */
export function stageEmail(job: Pick<Job, 'stageEmails'> | undefined, stage: Stage, app?: Pick<Application, 'offer'>): StageEmail | undefined {
  const own = job?.stageEmails?.[stage];
  let email: StageEmail | undefined;
  if (own) {
    if (!own.template) return undefined;
    email = INTERVIEW_TEMPLATES.includes(own.template) ? { template: TEMPLATE.update, mode: 'ask' } : own;
  } else {
    const template = stageTemplate(stage);
    email = template ? { template, mode: 'ask' } : undefined;
  }
  if (email && app && email.template === TEMPLATE.offer && (!app.offer || app.offer.status === 'declined')) {
    return { ...email, template: TEMPLATE.update };
  }
  return email;
}

/** Built-in template names and descriptions per language (custom templates show their own `name`). */
export const TEMPLATE_COPY: Record<string, Record<Lang, { name: string; description: string }>> = {
  [TEMPLATE.received]: {
    en: { name: 'Application Received', description: 'Sent when a candidate applies on the careers site' },
    vi: { name: 'Xác nhận nhận hồ sơ', description: 'Gửi khi ứng viên nộp hồ sơ trên trang tuyển dụng' },
  },
  [TEMPLATE.interview]: {
    en: { name: 'Interview Invitation', description: 'Sent when an interview is scheduled' },
    vi: { name: 'Thư mời phỏng vấn', description: 'Gửi khi lên lịch phỏng vấn' },
  },
  [TEMPLATE.reschedule]: {
    en: { name: 'Interview Rescheduled', description: 'Sent when an interview moves to a new time' },
    vi: { name: 'Đổi lịch phỏng vấn', description: 'Gửi khi buổi phỏng vấn được dời sang giờ khác' },
  },
  [TEMPLATE.cancelled]: {
    en: { name: 'Interview Cancelled', description: 'Sent when an upcoming interview is cancelled (e.g. the job is closed)' },
    vi: { name: 'Huỷ lịch phỏng vấn', description: 'Gửi khi buổi phỏng vấn sắp tới bị huỷ (ví dụ khi đóng vị trí)' },
  },
  [TEMPLATE.thanks]: {
    en: { name: 'Thank You for Interviewing', description: 'Sent after an interview round' },
    vi: { name: 'Cảm ơn sau phỏng vấn', description: 'Gửi sau một vòng phỏng vấn' },
  },
  [TEMPLATE.roundPassed]: {
    en: { name: 'Round Passed', description: 'Sent when a candidate passes an interview round' },
    vi: { name: 'Đạt vòng phỏng vấn', description: 'Gửi khi ứng viên đạt một vòng phỏng vấn' },
  },
  [TEMPLATE.offer]: {
    en: { name: 'Offer Letter', description: 'Sent with the job offer' },
    vi: { name: 'Thư mời nhận việc', description: 'Gửi kèm lời mời nhận việc (offer)' },
  },
  [TEMPLATE.update]: {
    en: { name: 'Application Update', description: 'General update when the application moves forward' },
    vi: { name: 'Cập nhật hồ sơ', description: 'Cập nhật chung khi hồ sơ chuyển sang bước tiếp theo' },
  },
  [TEMPLATE.rejection]: {
    en: { name: 'Rejection', description: 'Sent when a candidate is moved to Rejected' },
    vi: { name: 'Từ chối', description: 'Gửi khi ứng viên bị chuyển sang Từ chối' },
  },
};

/** Display name of a template in the UI language (built-ins are translated; custom ones keep their name). */
export function templateName(p: Pick<Prompt, 'id' | 'name'>, lang: Lang): string {
  const copy = TEMPLATE_COPY[p.id];
  return copy && p.name === copy.en.name ? copy[lang].name : p.name;
}

/** Description in the UI language: a built-in's untouched default is translated, an edited one shows as typed. */
export function templateDescription(p: Pick<Prompt, 'id' | 'description'>, lang: Lang): string {
  const copy = TEMPLATE_COPY[p.id];
  return copy && p.description === copy.en.description ? copy[lang].description : p.description;
}

/** Subject of an email template in a language (Vietnamese falls back to English; English to the name on old saves). */
export const templateSubject = (p: Pick<Prompt, 'name' | 'subject' | 'subjectVi'>, lang: Lang): string =>
  lang === 'vi' && p.subjectVi?.trim() ? p.subjectVi : p.subject?.trim() ? p.subject : p.name;

/** Body of an email template in a language (same fallback). */
export const templateText = (p: Pick<Prompt, 'text' | 'textVi'>, lang: Lang): string => (lang === 'vi' && p.textVi?.trim() ? p.textVi : p.text);

/** Placeholders still written as `{{key}}` in a text, once each, in order: an email with any of these must not go out. */
export function missingVars(...texts: string[]): string[] {
  return [...new Set(texts.flatMap((x) => [...x.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1])))];
}

/** Replaces `{{key}}` with vars[key]; unknown keys stay as written so a missing value is visible. */
export function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (vars[k] !== undefined && vars[k] !== '' ? vars[k] : m));
}

/** Amount plus its ISO currency code ("45.000.000 VND", "3,000 USD"), so staff and candidates never guess the currency. */
export function formatMoney(n: number, currency: Currency = 'VND'): string {
  const locale = currency === 'VND' ? 'vi-VN' : 'en-US';
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n)} ${currency}`;
}

/** "40.000.000 VND – 60.000.000 VND"; undefined when the job has no salary. */
export function salaryRange(job: Pick<Job, 'salaryMin' | 'salaryMax' | 'currency'>): string | undefined {
  const { salaryMin: lo, salaryMax: hi, currency } = job;
  if (!lo && !hi) return undefined;
  if (lo && hi) return `${formatMoney(lo, currency)} – ${formatMoney(hi, currency)}`;
  return formatMoney((lo || hi) as number, currency);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local "YYYY-MM-DDTHH:mm" for a Date. */
export function localStamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "Thu 20/11/2026 · 10:00" ("Th 5 …" in Vietnamese) from a local stamp. */
export function interviewTime(at: string, lang: 'en' | 'vi' = 'en'): string {
  const [date, time = ''] = at.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', { weekday: 'short' });
  return `${day} ${pad(d)}/${pad(m)}/${y} · ${time.slice(0, 5)}`;
}

/** "20/11/2026" from YYYY-MM-DD. */
export function shortDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

/** Earliest scheduled interview that has not started yet. */
export function nextInterview(app: Pick<Application, 'interviews'>, now: Date = new Date()): Interview | undefined {
  const stamp = localStamp(now);
  return (app.interviews ?? [])
    .filter((i) => i.status === 'scheduled' && i.at >= stamp)
    .sort((a, b) => a.at.localeCompare(b.at))[0];
}

export function scorecardAverage(sc: Pick<Scorecard, 'scores'>): number {
  return averageOf(sc.scores);
}

/** Handed-off applications are read-only: no moves, interviews or offer changes. */
export const isLocked = (app: Pick<Application, 'handoff'>): boolean => !!app.handoff;

/**
 * An accepted offer is final only while the candidate stays Hired. Moved back out of Hired (they backed out, or
 * the move was a mistake), the offer can be edited, sent again or recorded as declined.
 */
export const offerFinal = (app: Pick<Application, 'offer' | 'stage'>): boolean => app.offer?.status === 'accepted' && app.stage === 'hired';

/** Whether `userId` sits on a (not cancelled) round of this application and has not sent a scorecard for it yet. */
export function awaitsScorecardFrom(app: Pick<Application, 'interviews'>, userId: string): boolean {
  return (app.interviews ?? []).some((iv) => iv.status !== 'cancelled' && iv.interviewers.includes(userId) && !iv.scorecards.some((c) => c.by === userId));
}

/**
 * Independent feedback: an Interviewer on this round sees the other scorecards only after sending theirs.
 * Recruiters, leads and hiring managers decide on the feedback, so it is never hidden from them.
 */
export function scorecardsHiddenFrom(iv: Pick<Interview, 'interviewers' | 'scorecards'>, user: Pick<User, 'id' | 'role'>): boolean {
  return normalizeRole(user.role) === 'Interviewer' && iv.interviewers.includes(user.id) && !iv.scorecards.some((c) => c.by === user.id);
}

/** The browser's IANA zone, recorded on new interviews. */
export function localTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/** "GMT+7" for a zone on that date (handles summer time); empty when the zone is unknown. */
export function zoneLabel(timeZone: string | undefined, at: string): string {
  if (!timeZone) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(new Date(`${at}:00Z`));
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}
