import { stageEmail } from './hiring';
import { DEFAULT_PIPELINE, FIXED_END, FIXED_START, INAPPS_STAGE_NAMES, jobStageLabel, jobStages, middleStages } from './pipelineConfig';
import { INAPPS_PIPELINE } from './rounds';
import { END_STAGES } from './stages';
import type { Application, AutomationRule, DemoState, Job, Stage, StageEmail } from './types';

/*
 * Workspace default pipeline ("Quy trình mặc định"): the pipeline setup new jobs start from, edited from "All jobs" by
 * Super Admin / Recruitment Lead (perm 'pipeline.default') and optionally pushed onto existing jobs.
 */

/** The job fields that make up its pipeline setup (columns, names, SLA, automation, stage emails). */
export type PipelineSetup = Required<Pick<Job, 'pipeline' | 'stageNames' | 'stageSla' | 'automations' | 'stageEmails'>>;

/** Standard SLA (days a card may wait) per column; jobs and the default start from it. */
export const STANDARD_SLA: Job['stageSla'] = { new: 2, ai_screening: 1, screening: 5, interview: 7, assessment: 5, final_interview: 5, offer: 5 };

/**
 * The default before anyone edits it: the InApps process (CV screening → HR interview → Test / technical interview →
 * Manager interview → Offer), standard SLAs, no automation and the standard stage emails (no overrides). Names are
 * stored in Vietnamese; jobStageLabel shows the InApps names in the UI language.
 */
export function initialDefaultPipeline(): PipelineSetup {
  return {
    pipeline: [...INAPPS_PIPELINE],
    stageNames: { ...INAPPS_STAGE_NAMES.vi },
    // The full standard table (AI Screening's too, for when a job adds that column); only shown columns count.
    stageSla: { ...STANDARD_SLA },
    automations: [],
    stageEmails: {},
  };
}

/** The workspace's default pipeline (older saves and the mockup fixture have none stored: the initial one). */
export const defaultPipelineOf = (s: Pick<DemoState, 'defaultPipeline'>): PipelineSetup => s.defaultPipeline ?? initialDefaultPipeline();

/** A job's (or the default's) pipeline setup, with a job that never edited its columns on the standard ones. */
export function pipelineSetupOf(job: Partial<Pick<Job, keyof PipelineSetup>>): PipelineSetup {
  return {
    pipeline: [...(job.pipeline ?? DEFAULT_PIPELINE)],
    stageNames: { ...job.stageNames },
    stageSla: { ...job.stageSla },
    automations: (job.automations ?? []).map((r) => ({ ...r })),
    stageEmails: { ...job.stageEmails },
  };
}

/** A fresh copy of a setup to write onto a job (rules get ids of their own per job). */
export function copySetup(setup: PipelineSetup, ruleId: (i: number) => string = (i) => `r-def-${i}`): PipelineSetup {
  const s = pipelineSetupOf(setup);
  return { ...s, automations: s.automations.map((r, i) => ({ ...r, id: ruleId(i) })) };
}

const columnsOf = (setup: Pick<Job, 'pipeline'>): Stage[] => [
  ...FIXED_START, ...middleStages(setup), ...FIXED_END, ...(setup.pipeline?.includes('withdrawn') ? (['withdrawn'] as Stage[]) : []),
];

const ruleKey = (r: AutomationRule) =>
  [r.enabled, r.from, r.when, r.when === 'on_enter' ? '' : r.score ?? '', r.to, r.to === 'rejected' ? r.rejectCode ?? 'other' : ''].join('|');

const emailKey = (e: StageEmail | undefined) => (e ? `${e.template}|${e.mode}` : '');

/**
 * Whether two setups behave the same: same columns in the same order, same column names (an InApps name counts the
 * same in either language; a blank name is the standard label), same SLA, rules and effective stage emails.
 */
export function sameSetup(a: Partial<Pick<Job, keyof PipelineSetup>>, b: Partial<Pick<Job, keyof PipelineSetup>>): boolean {
  const ca = columnsOf(a);
  const cb = columnsOf(b);
  if (ca.length !== cb.length || ca.some((s, i) => s !== cb[i])) return false;
  for (const s of ca) {
    if (jobStageLabel(a, s, 'en') !== jobStageLabel(b, s, 'en')) return false;
    if (!END_STAGES.includes(s) && (a.stageSla?.[s] || 0) !== (b.stageSla?.[s] || 0)) return false;
    if (s !== 'new' && emailKey(stageEmail(a, s)) !== emailKey(stageEmail(b, s))) return false;
  }
  const ra = (a.automations ?? []).map(ruleKey);
  const rb = (b.automations ?? []).map(ruleKey);
  return ra.length === rb.length && ra.every((k, i) => k === rb[i]);
}

/**
 * Columns the job would drop under `setup` that still hold cards, with their counts. They stay on the board until
 * emptied (see jobStages), so applying never hides a card.
 */
export function strandedBy(job: Pick<Job, 'id' | 'pipeline'>, setup: Pick<Job, 'pipeline'>, apps: Pick<Application, 'jobId' | 'stage'>[]): { stage: Stage; n: number }[] {
  const mine = apps.filter((a) => a.jobId === job.id);
  const keep = new Set(columnsOf(setup));
  return jobStages(job, mine)
    .filter((s) => !keep.has(s))
    .map((stage) => ({ stage, n: mine.filter((a) => a.stage === stage).length }))
    .filter((x) => x.n > 0);
}
