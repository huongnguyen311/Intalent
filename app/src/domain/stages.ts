import { translate } from '../i18n/translate';
import type { Lang, Stage } from './types';

/**
 * Every stage in the standard order: New (shown as "Applied"), the InApps process (Screening → Assessment → Technical
 * Interview → Manager Interview), custom columns, Offer, then the end states (Hired is reached via the flow; Rejected
 * and Withdrawn end it early). AI Screening is no stage any more (saves holding it are folded into Screening on load).
 */
export const CUSTOM_STAGES: Stage[] = ['custom_1', 'custom_2', 'custom_3', 'custom_4', 'custom_5', 'custom_6'];

export const STAGES: Stage[] = [
  'new', 'screening', 'assessment', 'interview', 'final_interview', ...CUSTOM_STAGES, 'offer', 'hired', 'rejected', 'withdrawn',
];

/** Stages a card moves forward through, in global order (no Rejected/Withdrawn). A job may show its columns in another order. */
export const FORWARD_STAGES: Stage[] = ['new', 'screening', 'assessment', 'interview', 'final_interview', ...CUSTOM_STAGES, 'offer', 'hired'];

export const isCustomStage = (stage: Stage): boolean => CUSTOM_STAGES.includes(stage);

/** Stages that end an application: no SLA, no further work. */
export const END_STAGES: Stage[] = ['hired', 'rejected', 'withdrawn'];

export const isEnded = (stage: Stage): boolean => END_STAGES.includes(stage);

/** Rejected or Withdrawn: the application closed without a hire. */
export const isClosedOut = (stage: Stage): boolean => stage === 'rejected' || stage === 'withdrawn';

export function stageLabel(stage: Stage, lang: Lang): string {
  return translate(lang, `stage.${stage}`);
}
