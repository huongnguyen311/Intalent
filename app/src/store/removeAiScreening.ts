import type { Application, AutomationRule, DemoState, Job, Stage, StageHistoryEntry } from '../domain/types';

/*
 * AI Screening used to be a pipeline column; it is gone (the AI scores every card instead). Saves made before that may
 * still hold it, so every load folds it into Screening: cards and their history/rounds move to Screening, and the key
 * leaves every job's columns, names, SLAs, stage emails and automation rules (and the workspace default). Runs on every
 * load in every workspace; a save without it comes back unchanged (same object).
 */
const LEGACY = 'ai_screening';
const TO: Stage = 'screening';

const isLegacy = (s: string | undefined) => s === LEGACY;
const fold = (s: Stage): Stage => (isLegacy(s) ? TO : s);

function withoutKey<T>(rec: Partial<Record<Stage, T>> | undefined): Partial<Record<Stage, T>> | undefined {
  if (!rec || !(LEGACY in rec)) return rec;
  const rest = { ...rec } as Record<string, T | undefined>;
  delete rest[LEGACY];
  return rest as Partial<Record<Stage, T>>;
}

/** Rules into or out of AI Screening now use Screening; a rule that would then move a card to its own column is dropped. */
function rules(list: AutomationRule[] | undefined): AutomationRule[] | undefined {
  if (!list?.some((r) => isLegacy(r.from) || isLegacy(r.to))) return list;
  return list.map((r) => ({ ...r, from: fold(r.from), to: fold(r.to) })).filter((r) => r.from !== r.to);
}

function pipeline(p: Stage[] | undefined): Stage[] | undefined {
  if (!p?.some((s) => isLegacy(s))) return p;
  const out = p.map(fold);
  return out.filter((s, i) => out.indexOf(s) === i);
}

/** Stage-keyed setup of a job or of the default pipeline. */
function setup<T extends Partial<Pick<Job, 'pipeline' | 'stageNames' | 'stageSla' | 'stageEmails' | 'automations'>>>(j: T): T {
  return {
    ...j,
    ...(j.pipeline ? { pipeline: pipeline(j.pipeline) } : {}),
    ...(j.stageNames ? { stageNames: withoutKey(j.stageNames) } : {}),
    ...(j.stageSla ? { stageSla: withoutKey(j.stageSla) } : {}),
    ...(j.stageEmails ? { stageEmails: withoutKey(j.stageEmails) } : {}),
    ...(j.automations ? { automations: rules(j.automations) } : {}),
  };
}

/** History in Screening: a move from AI Screening to Screening collapses into the first of the two entries. */
function history(h: StageHistoryEntry[]): StageHistoryEntry[] {
  if (!h.some((e) => isLegacy(e.stage))) return h;
  const out = h.map((e) => ({ ...e, stage: fold(e.stage) }));
  return out.filter((e, i) => i === 0 || e.stage !== out[i - 1].stage || !(isLegacy(h[i].stage) || isLegacy(h[i - 1].stage)));
}

function application(a: Application): Application {
  return {
    ...a,
    stage: fold(a.stage),
    history: history(a.history),
    ...(a.interviews ? { interviews: a.interviews.map((i) => (i.stage && isLegacy(i.stage) ? { ...i, stage: TO } : i)) } : {}),
  };
}

/** The save with AI Screening folded into Screening everywhere; the same object when it has none. Idempotent. */
export function removeAiScreening(s: DemoState): DemoState {
  if (!JSON.stringify(s).includes(`"${LEGACY}"`)) return s;
  return {
    ...s,
    applications: s.applications.map(application),
    jobs: s.jobs.map((j) => setup(j)),
    ...(s.defaultPipeline ? { defaultPipeline: setup(s.defaultPipeline) } : {}),
  };
}
