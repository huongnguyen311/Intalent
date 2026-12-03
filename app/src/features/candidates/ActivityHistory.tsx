import { useMemo } from 'react';
import { userName } from '../../domain/users';
import { formatDateTime } from '../../i18n/dates';
import { useLang, useT } from '../../i18n/i18n';
import { actorLabel } from '../../domain/sources';
import { useStore } from '../../store/store';
import { useActivityDetail } from '../audit/useActivityDetail';

/** "3 Dec 2026, 14:05" in English, "03/12/2026 14:05" in Vietnamese. */
const fmt = (iso: string) => formatDateTime(iso);

/** Everything logged about this candidate (created, merged, owner change, emails, stages…), newest first. */
export function ActivityHistory({ candidateId }: { candidateId: string }) {
  const t = useT();
  const [lang] = useLang();
  const activities = useStore((s) => s.activities);
  const users = useStore((s) => s.users);
  const detailOf = useActivityDetail();
  const rows = useMemo(
    () =>
      activities
        .map((a, i) => ({ a, i }))
        .filter(({ a }) => a.candidateId === candidateId)
        .sort((x, y) => y.a.at.localeCompare(x.a.at) || y.i - x.i)
        .map(({ a }) => a),
    [activities, candidateId],
  );
  return (
    <section aria-label={t('profile.section.activity')}>
      <h3 className="text-base font-semibold text-ink dark:text-white mb-5 flex items-center gap-2">
        <span className="material-symbols-outlined text-[20px] text-primary">history</span> {t('profile.section.activity')}
      </h3>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('profile.activity.empty')}</p>
      ) : (
        <ol className="relative border-l border-line dark:border-dark-line ml-2 space-y-4">
          {rows.map((a, i) => (
            <li key={`${a.at}-${i}`} className="pl-4 relative">
              <span className="absolute -left-[5px] top-1.5 size-2.5 rounded-full bg-primary/70" />
              <p className="text-sm text-ink dark:text-white">{detailOf(a)}</p>
              <p className="text-xs text-ink-muted">{actorLabel(userName(users, a.by) || a.by, lang)} · {fmt(a.at)}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
