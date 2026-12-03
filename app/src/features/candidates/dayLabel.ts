import { isFixtureMode } from '../../data/fixtureMockup';
import { shortDate } from '../../domain/hiring';
import { formatDate } from '../../i18n/dates';

/**
 * One calendar day for display in the app's date format (EN "Nov 30, 2026", VI 30/11/2026), read from the stamp's
 * own date part like `shortDate`. The mockup fixture keeps the numeric dd/MM/yyyy it was captured with.
 */
export function dayLabel(iso: string): string {
  if (!iso) return '';
  return isFixtureMode() ? shortDate(iso) : formatDate(iso.slice(0, 10));
}
