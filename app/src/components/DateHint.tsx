import { useLang } from '../i18n/i18n';

/**
 * The picked day spelled out under a native date input, e.g. "Fri, Dec 4, 2026" / "T6, 04/12/2026".
 * A native <input type="date"> shows the browser's locale (often mm/dd/yyyy), which Vietnamese users read
 * as dd/mm; this line removes the doubt. Renders nothing for an empty or invalid value.
 */
export function DateHint({ value, scope }: { value: string | undefined; scope?: 'careers' }) {
  const [lang] = useLang(scope ?? 'app');
  const text = dateHintText(value, lang);
  if (!text) return null;
  return <p className="mt-1 text-xs text-ink-muted" data-testid="date-hint">{text}</p>;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "Fri, Dec 4, 2026" (en) or "T6, 04/12/2026" (vi) from YYYY-MM-DD; '' when unparseable. */
export function dateHintText(value: string | undefined, lang: 'en' | 'vi'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!m) return '';
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  if (Number.isNaN(date.getTime())) return '';
  if (lang === 'vi') {
    const wd = date.getDay() === 0 ? 'CN' : `T${date.getDay() + 1}`;
    return `${wd}, ${pad(d)}/${pad(mo)}/${y}`;
  }
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}
