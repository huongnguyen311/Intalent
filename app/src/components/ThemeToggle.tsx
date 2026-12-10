import { useEffect, useSyncExternalStore } from 'react';
import { isFixtureMode } from '../data/fixtureMockup';
import { useT } from '../i18n/i18n';

export type Theme = 'light' | 'dark';

const KEY = 'intalent.theme';
const listeners = new Set<() => void>();

function read(): Theme {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  listeners.forEach((l) => l());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => 'light',
  );
}

/**
 * Puts `dark` on <html> while a staff page is open and the user chose dark. Public pages (careers, login,
 * candidate portal) and the mockup fixture always stay light.
 */
export function useApplyTheme() {
  const theme = useTheme();
  useEffect(() => {
    const dark = theme === 'dark' && !isFixtureMode();
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : '';
    return () => {
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = '';
    };
  }, [theme]);
}

/** Light / dark switch, next to the language switch in the header. */
export function ThemeToggle() {
  const t = useT();
  const theme = useTheme();
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  const label = next === 'dark' ? t('theme.toDark') : t('theme.toLight');
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={label}
      title={label}
      className="size-8 inline-flex items-center justify-center rounded-lg border border-line dark:border-dark-line text-ink-muted hover:text-ink dark:text-gray-300 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
    >
      <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{theme === 'dark' ? 'light_mode' : 'dark_mode'}</span>
    </button>
  );
}
