import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../i18n/i18n';
import { useStore } from '../../store/store';
import { SuggestionsReview } from './SelfServicePanels';

/**
 * Review queue for candidate-proposed changes (seniority, English, skills): one bar over the pool that opens
 * into every pending proposal, so HR can approve or reject without opening each profile.
 */
export function PendingReviewBar() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const pending = useStore((s) => s.candidates.filter((c) => c.suggestions?.length));
  if (pending.length === 0) return null;
  const total = pending.reduce((n, c) => n + (c.suggestions?.length ?? 0), 0);
  return (
    <section data-testid="pending-review" className="bg-amber-50 dark:bg-amber-900/10 border-b border-amber-200 dark:border-amber-800 px-4 md:px-8 py-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 text-sm font-bold text-amber-800 dark:text-amber-300 text-left"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">rule</span>
        <span className="flex-1">{t('pending.title', {
          who: pending.length === 1 ? t('pending.whoOne') : t('pending.who', { n: pending.length }),
          what: total === 1 ? t('pending.whatOne') : t('pending.what', { m: total }),
        })}</span>
        <span className="text-xs font-semibold underline">{t(open ? 'pending.hide' : 'pending.show')}</span>
      </button>
      {open && (
        <ul className="mt-3 grid gap-3 lg:grid-cols-2 max-h-[40vh] overflow-y-auto custom-scrollbar">
          {pending.map((c) => (
            <li key={c.id} className="space-y-1.5">
              <Link to={`/candidates/${c.id}`} className="text-sm font-bold text-ink dark:text-white hover:text-primary">{c.name}</Link>
              <SuggestionsReview candidate={c} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
