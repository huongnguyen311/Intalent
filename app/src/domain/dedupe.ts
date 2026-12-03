import type { Candidate } from './types';
import { normalizeEmail, normalizePhone } from './normalize';

/** What a duplicate matched on: the dedupe key that was used. */
export type DuplicateBasis = 'email' | 'phone';

/** Dedupe key: normalized email first, else normalized phone; returns the match and the key it matched on. */
export function findDuplicateMatch(
  cands: Candidate[],
  input: { email?: string; phone?: string },
): { candidate: Candidate; by: DuplicateBasis } | undefined {
  const email = input.email ? normalizeEmail(input.email) : '';
  if (email) {
    const candidate = cands.find((c) => normalizeEmail(c.email) === email);
    return candidate && { candidate, by: 'email' };
  }
  const phone = input.phone ? normalizePhone(input.phone) : '';
  if (phone) {
    const candidate = cands.find((c) => c.phone && normalizePhone(c.phone) === phone);
    return candidate && { candidate, by: 'phone' };
  }
  return undefined;
}

/** Dedupe key: normalized email first, else normalized phone. */
export function findDuplicate(
  cands: Candidate[],
  input: { email?: string; phone?: string },
): Candidate | undefined {
  return findDuplicateMatch(cands, input)?.candidate;
}
