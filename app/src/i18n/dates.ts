import type { Lang } from '../domain/types';
import { useStore } from '../store/store';

/** The app UI language right now (fixture mode pins English). Components calling these helpers re-render via useT. */
export const appLang = (): Lang => useStore.getState().ui?.lang ?? 'en';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * One calendar day for display: "Jun 8, 2026" in English (the mockup's format), dd/MM/yyyy in Vietnamese.
 * Read in UTC, like the stored day stamps it is mostly given.
 */
export function formatDate(iso: string, lang: Lang = appLang(), opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (lang === 'vi') {
    const day = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
    if (opts.year && !opts.month) return String(d.getUTCFullYear());
    return opts.year ? `${day}/${d.getUTCFullYear()}` : day;
  }
  return d.toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
}

/** A moment in local time: "3 Dec 2026, 14:05" in English, "03/12/2026 14:05" in Vietnamese. */
export function formatDateTime(iso: string, lang: Lang = appLang()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (lang === 'vi') return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}
