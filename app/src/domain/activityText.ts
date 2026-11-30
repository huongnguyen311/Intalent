import { REJECT_CODES } from './pipelineConfig';
import { STAGES } from './stages';
import type { Activity, RejectCode, Stage } from './types';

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
