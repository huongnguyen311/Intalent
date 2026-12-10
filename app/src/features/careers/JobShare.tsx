import { useEffect, useState, type ReactNode } from 'react';
import type { Job } from '../../domain/types';
import { useT } from '../../i18n/i18n';
import { useEmployerName } from './branding';

const shareUrl = (job: Job) => `${window.location.origin}/careers/${job.id}`;

/** Copies the job link; the "copied" label shows for two seconds. */
function useCopy(job: Job): [boolean, () => void] {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);
  const copy = () => {
    navigator.clipboard?.writeText(shareUrl(job)).then(() => setCopied(true), () => setCopied(false));
  };
  return [copied, copy];
}

/** Header button: the device share sheet where there is one (phones), otherwise copy the link. */
export function ShareButton({ job }: { job: Job }) {
  const t = useT('careers');
  const [copied, copy] = useCopy(job);
  const share = () => {
    if (typeof navigator.share === 'function') {
      navigator.share({ title: job.title, url: shareUrl(job) }).catch(() => undefined);
    } else copy();
  };
  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex items-center gap-2 h-10 px-4 rounded-full bg-white/10 hover:bg-white/15 ring-1 ring-white/15 text-sm font-semibold text-white"
    >
      <span className="material-symbols-outlined text-[18px]">{copied ? 'check' : 'ios_share'}</span>
      <span aria-live="polite">{t(copied ? 'careers.share.copied' : 'careers.share.button')}</span>
    </button>
  );
}

function Circle({ label, href, onClick, children }: { label: string; href?: string; onClick?: () => void; children: ReactNode }) {
  const cls = 'size-10 grid place-items-center rounded-full bg-gray-100 text-gray-700 hover:bg-sidebar-dark hover:text-white transition-colors';
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className={cls}>{children}</a>
  ) : (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={cls}>{children}</button>
  );
}

/** Sidebar row of share targets: copy link, LinkedIn, Facebook, e-mail. */
export function SharePanel({ job }: { job: Job }) {
  const t = useT('careers');
  const employer = useEmployerName();
  const [copied, copy] = useCopy(job);
  const url = encodeURIComponent(shareUrl(job));
  const subject = encodeURIComponent(t('careers.share.emailSubject', { job: job.title, company: employer }));
  return (
    <div className="mt-6 pt-6 border-t border-hairline">
      <p className="text-sm font-bold">{t('careers.share.title')}</p>
      <div className="mt-3 flex items-center gap-2">
        <Circle label={t('careers.share.copy')} onClick={copy}>
          <span className="material-symbols-outlined text-[20px]">{copied ? 'check' : 'link'}</span>
        </Circle>
        <Circle label="LinkedIn" href={`https://www.linkedin.com/sharing/share-offsite/?url=${url}`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[18px]" fill="currentColor">
            <path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
          </svg>
        </Circle>
        <Circle label="Facebook" href={`https://www.facebook.com/sharer/sharer.php?u=${url}`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[18px]" fill="currentColor">
            <path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.41 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />
          </svg>
        </Circle>
        <Circle label={t('careers.share.email')} href={`mailto:?subject=${subject}&body=${url}`}>
          <span className="material-symbols-outlined text-[20px]">mail</span>
        </Circle>
        <span aria-live="polite" className="ml-1 text-xs font-semibold text-emerald-700">{copied ? t('careers.share.copied') : ''}</span>
      </div>
    </div>
  );
}
