import { formatDate } from '../../i18n/dates';

/** "Jun 8" (English) / "08/06" (Vietnamese) */
export const monthDay = (iso: string) => formatDate(iso, undefined, { month: 'short', day: 'numeric' });
/** "2026" */
export const year = (iso: string) => formatDate(iso, undefined, { year: 'numeric' });
/** "Jun 8, 2026" (English) / "08/06/2026" (Vietnamese), following the UI language. */
export const fullDate = (iso: string) => formatDate(iso);
