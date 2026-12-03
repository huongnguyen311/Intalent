import type { Lang } from './types';
import { translate } from '../i18n/translate';
import type { TKey } from '../i18n/en';

/** Every `source` label the app writes, so seed data and live flows agree. */
export const SOURCE_CAREERS = 'Careers page';
export const SOURCE_CV_UPLOAD = 'CV Upload';
export const SOURCE_ULTRA_UPLOAD = 'Ultra Upload';
export const SOURCE_TALENT_POOL = 'Talent Pool';
export const SOURCE_MANUAL = 'Manual';
export const SOURCE_REFERRAL = 'Referral';
// Campaign applicants carry the campaign name as their source.

/** Activity `by` for applications that arrive without a signed-in user (self-service, not a TA upload). */
export const CAREERS_ACTOR = 'Careers site';


/** Display keys for the stored source / actor strings above (the stored values never change, so filters keep matching). */
const SOURCE_KEYS: Record<string, TKey> = {
  [SOURCE_CAREERS]: 'source.careers',
  [SOURCE_CV_UPLOAD]: 'source.cvUpload',
  [SOURCE_ULTRA_UPLOAD]: 'source.ultraUpload',
  [SOURCE_TALENT_POOL]: 'source.talentPool',
  [SOURCE_MANUAL]: 'source.manual',
  [SOURCE_REFERRAL]: 'source.referral',
  [CAREERS_ACTOR]: 'source.careersActor',
};

/**
 * A stored `source` (or system actor such as CAREERS_ACTOR) in the UI language. English shows the stored text
 * unchanged; anything unknown (campaign names, free-typed sources, people's names) is returned as is.
 */
export function sourceLabel(value: string | undefined, lang: Lang): string {
  if (!value) return value ?? '';
  const key = SOURCE_KEYS[value];
  return key && lang !== 'en' ? translate(lang, key) : value;
}

/** Same mapping for an activity / application `by` that is not a user (e.g. "Careers site"). */
export const actorLabel = sourceLabel;
