import type { Lang } from '../domain/types';
import { useStore } from '../store/store';

/** The app UI language right now (fixture mode pins English). Components calling these helpers re-render via useT. */
export const appLang = (): Lang => useStore.getState().ui?.lang ?? 'en';

/** Mockup-fixture mode (?fixture=mockup); inlined, not imported from data/, to keep this module free of seed imports. */
const fixture = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('fixture') === 'mockup';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * One calendar day for display: "8 Jun 2026" in English, dd/MM/yyyy in Vietnamese. One format app-wide, so a
 * day never reads ambiguously (11/09 vs 9/11). The mockup fixture keeps the mockup's "Jun 8, 2026" for the pixel diff.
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
  return d.toLocaleDateString(fixture() ? 'en-US' : 'en-GB', { timeZone: 'UTC', ...opts });
}

/** A moment in local time: "3 Dec 2026, 14:05" in English, "03/12/2026 14:05" in Vietnamese. */
export function formatDateTime(iso: string, lang: Lang = appLang()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (lang === 'vi') return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}
