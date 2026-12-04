import { localStamp } from './hiring';
import type { Offer } from './types';

/** A sent offer whose answer-by date (validUntil, YYYY-MM-DD, inclusive) has passed. Its status is never changed for it. */
export function offerExpired(offer: Pick<Offer, 'status' | 'validUntil'>, now: number = Date.now()): boolean {
  return offer.status === 'sent' && !!offer.validUntil && offer.validUntil < localStamp(new Date(now)).slice(0, 10);
}
