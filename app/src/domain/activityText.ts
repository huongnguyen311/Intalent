import { REJECT_CODES } from './pipelineConfig';
import { STAGES } from './stages';
import type { TKey } from '../i18n/en';
import { interviewTime } from './hiring';
import { roundName } from './rounds';
import { sourceLabel } from './sources';
import type { Activity, Lang, RejectCode, Stage } from './types';

/** A stage move read back from its activity: "Moved to screening" (seed) or "new to rejected [skills]: note" (live). */
export type StageChange = { from?: Stage; to: Stage; code?: RejectCode; note?: string };

const isStage = (s: string | undefined): s is Stage => !!s && STAGES.includes(s as Stage);

/**
 * Stage-change activities store raw stage ids in `detail`; this pulls them out so the UI can show the job's own
 * column names. Returns undefined for any other activity or a detail it does not recognise.
 */
export function parseStageChange(a: Pick<Activity, 'type' | 'detail'>): StageChange | undefined {
  if (a.type !== 'stage_changed') return undefined;
  const moved = /^Moved to (\S+)$/.exec(a.detail);
  if (moved) return isStage(moved[1]) ? { to: moved[1] } : undefined;
  const m = /^(\S+) to (\S+?)(?: \[(\w+)\])?(?:: ([\s\S]*))?$/.exec(a.detail);
  if (!m || !isStage(m[1]) || !isStage(m[2])) return undefined;
  const code = REJECT_CODES.includes(m[3] as RejectCode) ? (m[3] as RejectCode) : undefined;
  return { from: m[1], to: m[2], ...(code ? { code } : {}), ...(m[4] ? { note: m[4] } : {}) };
}

/** Channels an application arrives through (Application['via']), as logged in "Added to pipeline via …". */
const VIAS = ['careers', 'talent_pool', 'campaign', 'manual'];

type Tr = (key: TKey, vars?: Record<string, string | number>) => string;

/** "Thu 20/11/2026 · 10:00" as logged (English weekday) back to a local stamp, so it can be shown in the UI language. */
function relocalizeTime(s: string, lang: Lang): string {
  const m = /^\S+ (\d{2})\/(\d{2})\/(\d{4}) · (\d{2}:\d{2})$/.exec(s.trim());
  return m ? interviewTime(`${m[3]}-${m[2]}-${m[1]}T${m[4]}`, lang) : s;
}

/**
 * Activity details are logged in English (they are also the audit record). This renders the common ones in the UI
 * language; English, and anything it does not recognise, is returned exactly as logged. Stage moves are handled by
 * parseStageChange, which also knows the job's own column names.
 */
export function localizeActivityDetail(a: Pick<Activity, 'type' | 'detail'>, t: Tr, lang: Lang): string {
  const d = a.detail;
  if (lang === 'en' || !d) return d;
  let m: RegExpExecArray | null;
  const time = (s: string) => relocalizeTime(s, lang);
  const outcome = (w: string) => (w === 'passed' ? t('round.result.pass') : w === 'failed' ? t('round.result.fail') : w === 'cleared' ? t('round.history.cleared') : w);
  if (a.type === 'round_result' && (m = /^(.+): (passed|failed)(?: \(([\s\S]*)\))?$/.exec(d)))
    return t('activity.round.result', { round: roundName(m[1], lang), outcome: outcome(m[2]) }) + (m[3] ? ` (${m[3]})` : '');
  if (a.type === 'round_result_changed' && (m = /^(.+): (\w+) → (\w+)\. Reason: ([\s\S]*)$/.exec(d)))
    return t('activity.round.changed', { round: roundName(m[1], lang), from: outcome(m[2]), to: outcome(m[3]), reason: m[4] });
  if ((m = /^(.+) cancelled \(candidate \w+\)$/.exec(d))) return t('activity.round.cancelledOnClose', { round: roundName(m[1], lang) });
  if (a.type === 'interview_cancelled' && (m = /^(.+) cancelled$/.exec(d))) return t('activity.round.cancelled', { round: roundName(m[1], lang) });
  if ((m = /^(.+) scheduled for (.+)$/.exec(d))) return t('activity.text.scheduled', { round: roundName(m[1], lang), time: time(m[2]) });
  if ((m = /^(.+) rescheduled: (.+)$/.exec(d))) {
    const [from, to] = m[2].split(' → ');
    const what = m[2] === 'details updated' ? t('activity.text.detailsUpdated') : to ? `${time(from)} → ${time(to)}` : m[2];
    return t('activity.text.rescheduled', { round: roundName(m[1], lang), what });
  }
  if ((m = /^Email sent: ([\s\S]*)$/.exec(d))) return t('activity.text.emailSent', { subject: m[1] });
  if ((m = /^Added to Talent Pool via (.+)$/.exec(d))) return t('activity.text.addedToPool', { source: sourceLabel(m[1], lang) });
  if ((m = /^Added to pipeline via (.+) \((.+)\)$/.exec(d))) return t('activity.text.addedToPipeline', { via: VIAS.includes(m[1]) ? t(`via.${m[1]}` as TKey) : m[1], source: sourceLabel(m[2], lang) });
  if ((m = /^Added to (.+) via (.+)$/.exec(d))) return t('activity.text.addedToJobVia', { job: m[1], source: sourceLabel(m[2], lang) });
  if ((m = /^Added to (.+)$/.exec(d))) return t('activity.text.addedToJob', { job: m[1] });
  if ((m = /^Existing profile updated via (.+)$/.exec(d))) return t('activity.text.merged', { source: sourceLabel(m[1], lang) });
  if ((m = /^AI evaluation v(\d+): (.+)$/.exec(d))) return t('activity.text.aiEvaluation', { version: m[1], score: m[2] });
  if ((m = /^Scorecard for (.+): (.+)$/.exec(d))) return t('activity.text.scorecard', { round: roundName(m[1], lang), recommendation: m[2] });
  if (d === 'Offer sent') return t('activity.text.offerSent');
  if (d === 'Offer created') return t('activity.text.offerCreated');
  if ((m = /^New CV uploaded: (.+)$/.exec(d))) return t('activity.text.newCv', { file: m[1] });
  if ((m = /^Could not read CV: (.+)$/.exec(d))) return t('activity.text.parseFailed', { file: m[1] });
  if ((m = /^CV owner changed from (.*) to (.+)$/.exec(d))) return t('activity.text.ownerChanged', { from: m[1] === 'nobody' ? '—' : m[1], to: m[2] });
  if ((m = /^Profile edited: (.+)$/.exec(d))) return t('activity.text.profileEdited', { fields: m[1] });
  if (d === 'Viewed email and phone') return t('activity.text.contactViewed');
  if (d === 'Personal data erased on request') return t('activity.text.erased');
  if ((m = /^Note added for (.+)$/.exec(d))) return t('activity.text.noteAdded', { name: m[1] });
  if (d === 'Note linked to existing profile') return t('activity.text.noteLinked');
  if ((m = /^Exported (\d+) candidates with email and phone \(CSV\)$/.exec(d))) return t('activity.text.exported', { n: m[1] });
  return d;
}
