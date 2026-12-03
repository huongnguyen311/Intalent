import type { RejectCode, Stage } from '../../domain/types';

import { canMoveTo } from '../../domain/permissions';
import { jobStages } from '../../domain/pipelineConfig';
import { currentUser, me } from '../../store/session';
import { useStore } from '../../store/store';

/** 'needs_note': a real move; the caller collects an optional note (required for Rejected) then calls `commitMove`. */
export type DropOutcome = 'none' | 'needs_note' | 'locked' | 'forbidden';

/**
 * What a drop (or a "Move to…" pick) does. Dropping outside any column or back on the card's own column
 * changes nothing; any real move waits for the note dialog and is applied by `commitMove`.
 */
export function handleDrop(appId: string, over: Stage | null): DropOutcome {
  const app = useStore.getState().applications.find((a) => a.id === appId);
  if (!app || !over || over === app.stage) return 'none';
  if (app.handoff) return 'locked';
  const { jobs, applications } = useStore.getState();
  const job = jobs.find((j) => j.id === app.jobId);
  // Same column order the board and the "Move to" menu use (occupied removed columns included).
  const order = job ? jobStages(job, applications.filter((a) => a.jobId === job.id)) : undefined;
  if (!canMoveTo(currentUser(), app, over, order)) return 'forbidden';
  return 'needs_note';
}

/**
 * Applies a confirmed move; the note lands on the history entry (and is the rejection reason for Rejected).
 * `cancelUpcoming: false` keeps the card's upcoming rounds when it leaves the process (they are cancelled by default).
 */
export function commitMove(appId: string, to: Stage, note: string, by: string = me(), code?: RejectCode, cancelUpcoming?: boolean): boolean {
  const opts = { ...(code ? { code } : {}), ...(cancelUpcoming === false ? { cancelUpcoming } : {}) };
  return useStore.getState().moveStage(appId, to, by, undefined, note, Object.keys(opts).length ? opts : undefined);
}
