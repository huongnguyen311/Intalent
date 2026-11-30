import type { ParseField, ParseResult } from './types';

/**
 * Two-tier review rule for AI CV parsing: key fields (email, phone, main skills) need a human check below 0.7,
 * every other field below 0.6. Kept dependency-free so both the parser and pool-quality metrics can use it.
 */
export const KEY_CONFIDENCE = 0.7;
export const OTHER_CONFIDENCE = 0.6;
export const KEY_PARSE_FIELDS: readonly ParseField[] = ['email', 'phone', 'skills'];

export function confidenceThreshold(field: ParseField): number {
  return KEY_PARSE_FIELDS.includes(field) ? KEY_CONFIDENCE : OTHER_CONFIDENCE;
}

export function isLowConfidence(field: ParseField, confidence: number | undefined): boolean {
  return confidence !== undefined && confidence < confidenceThreshold(field);
}

/** Any parsed field under its threshold. */
export function hasLowConfidence(parse: Pick<ParseResult, 'confidence'>): boolean {
  return (Object.entries(parse.confidence) as [ParseField, number | undefined][]).some(([f, v]) => isLowConfidence(f, v));
}
