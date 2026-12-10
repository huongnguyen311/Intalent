import { Toaster as SonnerToaster, toast as sonnerToast } from 'sonner';
import { isFixtureMode } from '../data/fixtureMockup';
import { useTheme } from './ThemeToggle';

export type ToastType = 'success' | 'error' | 'info';

/** Sonner renders the `data-sonner-*` markup styled by the CSS in index.html. */
export function toast(message: string, type: ToastType = 'success') {
  if (type === 'info') return sonnerToast(message);
  return sonnerToast[type](message);
}

/** A toast with an Undo button, for removals that happen at once (no confirm dialog). */
export function toastUndo(message: string, undoLabel: string, onUndo: () => void) {
  return sonnerToast(message, { action: { label: undoLabel, onClick: onUndo }, duration: 6000 });
}

export function Toaster() {
  const theme = useTheme();
  return <SonnerToaster theme={theme === 'dark' && !isFixtureMode() ? 'dark' : 'light'} />;
}
