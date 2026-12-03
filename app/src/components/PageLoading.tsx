import { useT } from '../i18n/i18n';

/** Suspense fallback while a lazily loaded part of the app (the staff pages) downloads: a quiet centred spinner. */
export function PageLoading() {
  const t = useT();
  return (
    <div role="status" className="min-h-screen grid place-items-center bg-background-light dark:bg-background-dark">
      <span aria-hidden="true" className="size-8 rounded-full border-[3px] border-primary/20 border-t-primary animate-spin" />
      <span className="sr-only">{t('app.loading')}</span>
    </div>
  );
}
