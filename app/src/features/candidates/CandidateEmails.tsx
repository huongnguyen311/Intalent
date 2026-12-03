import { useMemo, useState } from 'react';
import { userName } from '../../domain/users';
import { useT } from '../../i18n/i18n';
import { useStore } from '../../store/store';
import { fullDate } from '../jds/format';

/**
 * "Emails sent" on the candidate profile: every email sent to this candidate across all their applications, newest
 * first, with date, job, subject, sent automatically / manually, and who sent it. A row opens to show the body.
 */
export function CandidateEmails({ candidateId }: { candidateId: string }) {
  const t = useT();
  const all = useStore((s) => s.emails);
  const applications = useStore((s) => s.applications);
  const jobs = useStore((s) => s.jobs);
  const users = useStore((s) => s.users);
  const [openId, setOpenId] = useState<string | null>(null);
  const emails = useMemo(
    () => all.filter((e) => e.candidateId === candidateId).sort((a, b) => b.at.localeCompare(a.at)),
    [all, candidateId],
  );
  const jobOf = (appId?: string) => {
    const app = appId ? applications.find((a) => a.id === appId) : undefined;
    return app ? jobs.find((j) => j.id === app.jobId)?.title : undefined;
  };

  return (
    <section aria-label={t('email.history')} data-testid="candidate-emails">
      <h3 className="text-base font-semibold text-ink dark:text-white mb-5 flex items-center gap-2">
        <span className="material-symbols-outlined text-[20px] text-primary">mail</span> {t('email.history')}
        {emails.length > 0 && <span className="text-xs font-semibold text-ink-muted">({emails.length})</span>}
      </h3>
      {emails.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('email.none')}</p>
      ) : (
        <ul className="space-y-2">
          {emails.map((e) => {
            const job = jobOf(e.applicationId);
            const open = openId === e.id;
            return (
              <li key={e.id} className="rounded-xl bg-background-light dark:bg-dark-canvas">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : e.id)}
                  aria-expanded={open}
                  className="w-full text-left px-3 py-2 flex items-start gap-2"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-ink-muted mt-0.5">{open ? 'expand_less' : 'expand_more'}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-ink dark:text-white truncate">{e.subject}</span>
                    <span className="block text-xs text-ink-muted">
                      {fullDate(e.at)}
                      {job && <> · {job}</>}
                      {' · '}{userName(users, e.by) || e.by}
                      <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-px rounded-full bg-gray-100 dark:bg-white/10 text-2xs font-semibold text-ink-muted align-middle">
                        <span aria-hidden="true" className="material-symbols-outlined text-[12px]">{e.auto ? 'smart_toy' : 'person'}</span>
                        {t(e.auto ? 'email.auto' : 'email.manual')}
                      </span>
                    </span>
                  </span>
                </button>
                {open && <pre className="px-3 pb-3 pl-9 text-xs whitespace-pre-wrap font-sans text-ink dark:text-white">{e.body}</pre>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
