import { afterEach, describe, expect, it } from 'vitest';
import { fullDate, monthDay } from '../features/jds/format';
import { useStore } from '../store/store';
import { formatDate, formatDateTime } from './dates';

const setLang = (lang: 'en' | 'vi') => useStore.setState((s) => ({ ui: { ...s.ui, lang } }));

afterEach(() => setLang('en'));

describe('locale-aware dates', () => {
  it('English keeps the mockup formats', () => {
    expect(formatDate('2026-12-03T00:00:00Z', 'en')).toBe('Dec 3, 2026');
    expect(formatDateTime(new Date(2026, 11, 3, 14, 5).toISOString(), 'en')).toBe('3 Dec 2026, 14:05');
  });

  it('Vietnamese uses dd/MM/yyyy', () => {
    expect(formatDate('2026-12-03T00:00:00Z', 'vi')).toBe('03/12/2026');
    expect(formatDateTime(new Date(2026, 11, 3, 14, 5).toISOString(), 'vi')).toBe('03/12/2026 14:05');
  });

  it('the shared JD helpers follow the UI language', () => {
    expect(fullDate('2026-12-03T00:00:00Z')).toBe('Dec 3, 2026');
    setLang('vi');
    expect(fullDate('2026-12-03T00:00:00Z')).toBe('03/12/2026');
    expect(monthDay('2026-12-03T00:00:00Z')).toBe('03/12');
  });
});
