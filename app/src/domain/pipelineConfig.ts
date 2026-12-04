import { aiRank } from './aiEvaluation';
import { CUSTOM_STAGES, STAGES, stageLabel } from './stages';
import type { Application, AutomationRule, Job, Lang, RejectCode, Stage } from './types';

/** Columns every job has: New first, Hired and Rejected last. */
export const FIXED_START: Stage[] = ['new'];
export const FIXED_END: Stage[] = ['hired', 'rejected'];

/** Middle columns a job may add, remove and reorder (built-in rounds plus custom slots). */
export const OPTIONAL_STAGES: Stage[] = ['screening', 'assessment', 'interview', 'final_interview', ...CUSTOM_STAGES, 'offer'];

/**
 * A job that never edited its columns runs the InApps process. With the fixed columns the board reads: Applied,
 * Screening, Assessment, Technical Interview, Manager Interview, Offer, Hired, Rejected.
 */
export const DEFAULT_PIPELINE: Stage[] = ['screening', 'assessment', 'interview', 'final_interview', 'offer'];

export const REJECT_CODES: RejectCode[] = [
  'skills', 'experience', 'salary', 'culture', 'english', 'no_response', 'filled', 'job_closed', 'offer_declined', 'withdrew', 'other',
];

/** Reasons where the candidate left on their own (reported apart from "the company rejected"); no rejection email by default. */
export const CANDIDATE_LEFT_CODES: RejectCode[] = ['offer_declined', 'withdrew'];
export const candidateLeft = (code?: RejectCode): boolean => !!code && CANDIDATE_LEFT_CODES.includes(code);

/** Reasons a rule may reject with: a rule judges the CV, so it never claims the candidate left or the job closed. */
export const RULE_REJECT_CODES: RejectCode[] = ['skills', 'experience', 'english', 'other'];

type PipelineJob = Pick<Job, 'pipeline'>;

/** The job's middle columns in its own order. */
export const middleStages = (job: PipelineJob): Stage[] => (job.pipeline ?? DEFAULT_PIPELINE).filter((s) => OPTIONAL_STAGES.includes(s));

/** Withdrawn is an optional end column (a candidate can still withdraw; the column then appears). */
const showsWithdrawn = (job: PipelineJob) => !!job.pipeline?.includes('withdrawn');

/**
 * Columns a job's board shows, in its order: New, its middle columns, Hired, Rejected (and Withdrawn when on).
 * A removed column that still holds applications stays so no card disappears, placed where it falls in the
 * standard flow (right after the last column that comes before it).
 */
export function jobStages(job: PipelineJob, apps: Pick<Application, 'stage'>[] = []): Stage[] {
  const used = new Set(apps.map((a) => a.stage));
  const mid = [...middleStages(job)];
  const stranded = STAGES.filter((s) => OPTIONAL_STAGES.includes(s) && !mid.includes(s) && used.has(s));
  for (const s of stranded) {
    const rank = STAGES.indexOf(s);
    let at = 0;
    mid.forEach((m, i) => { if (STAGES.indexOf(m) < rank) at = i + 1; });
    mid.splice(at, 0, s);
  }
  const end = [...FIXED_END, ...(showsWithdrawn(job) || used.has('withdrawn') ? (['withdrawn'] as Stage[]) : [])];
  return [...FIXED_START, ...mid, ...end];
}

/** True when this job runs the stage (an automation never moves a card into a removed column). */
export const stageEnabled = (job: PipelineJob, stage: Stage): boolean =>
  FIXED_START.includes(stage) || FIXED_END.includes(stage) || (stage === 'withdrawn' ? showsWithdrawn(job) : middleStages(job).includes(stage));

/**
 * The InApps template's column names, stored on the job in the language it was applied in (job names are plain text).
 * They are the standard labels ('stage.*' in i18n) word for word, so a job on the template reads like any other.
 */
export const INAPPS_STAGE_NAMES: Record<Lang, Partial<Record<Stage, string>>> = {
  vi: {
    screening: 'Sàng lọc hồ sơ',
    assessment: 'Bài test',
    interview: 'Phỏng vấn chuyên môn',
    final_interview: 'Phỏng vấn quản lý',
    offer: 'Offer',
  },
  en: {
    screening: 'Screening',
    assessment: 'Assessment',
    interview: 'Technical Interview',
    final_interview: 'Manager Interview',
    offer: 'Offer',
  },
};

/**
 * The template's names before the process was reordered (stage 'interview' was the HR interview then). Saves made
 * back then keep them on their jobs; they still switch language like the current names (never migrated).
 */
const LEGACY_INAPPS_STAGE_NAMES: Record<Lang, Partial<Record<Stage, string>>> = {
  vi: { screening: 'Sàng lọc CV', interview: 'Phỏng vấn HR', assessment: 'Bài test / PV kỹ thuật', final_interview: 'Phỏng vấn quản lý', offer: 'Offer' },
  en: { screening: 'CV screening', interview: 'HR interview', assessment: 'Test / technical interview', final_interview: 'Manager interview', offer: 'Offer' },
};

/**
 * The job's own column name, else the standard label. A name that is exactly the InApps template's name in the other
 * language shows in the current UI language, so an InApps job applied in Vietnamese still reads in English (and back).
 */
export function jobStageLabel(job: Pick<Job, 'stageNames'> | undefined, stage: Stage, lang: Lang): string {
  const own = job?.stageNames?.[stage]?.trim();
  if (!own) return stageLabel(stage, lang);
  const other: Lang = lang === 'vi' ? 'en' : 'vi';
  for (const names of [INAPPS_STAGE_NAMES, LEGACY_INAPPS_STAGE_NAMES]) if (own === names[other][stage]) return names[lang][stage] ?? own;
  return own;
}

/** First unused custom slot for this job, or undefined when all six are taken. */
export const nextCustomStage = (job: PipelineJob): Stage | undefined => CUSTOM_STAGES.find((s) => !middleStages(job).includes(s));

/** Starter rules offered in Pipeline settings: once the AI has scored a new application, route it by score. */
export function suggestedRules(): AutomationRule[] {
  return [
    { id: 'r-pass', enabled: true, from: 'new', when: 'score_gte', score: 70, to: 'screening' },
    { id: 'r-fail', enabled: true, from: 'new', when: 'score_lt', score: 40, to: 'rejected', rejectCode: 'skills' },
  ];
}

/** First enabled rule that fires for this application right now, or undefined. Pure: the store applies it. */
export function matchRule(app: Pick<Application, 'stage' | 'aiEvaluations' | 'aiPending' | 'handoff'> & { history?: Application['history'] }, job: Pick<Job, 'automations' | 'pipeline'>): AutomationRule | undefined {
  if (app.handoff) return undefined;
  // HR re-opened this application after a rejection: a rule never rejects it again, only a person can.
  const reopened = app.stage !== 'rejected' && (app.history ?? []).some((h) => h.stage === 'rejected');
  return (job.automations ?? []).find((r) => {
    if (!r.enabled || r.from !== app.stage || r.to === app.stage || !stageEnabled(job, r.to)) return false;
    if (reopened && r.to === 'rejected') return false;
    if (r.when === 'on_enter') return true;
    if (app.aiPending) return false;
    const score = aiRank(app);
    if (score < 0 || r.score === undefined) return false;
    return r.when === 'score_gte' ? score >= r.score : score < r.score;
  });
}
