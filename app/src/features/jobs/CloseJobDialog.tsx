import { useEffect, useState } from 'react';
import { Modal } from '../../components/Modal';
import { toast } from '../../components/Toast';
import { BTN_GHOST, FIELD } from '../../components/ui';
import { EMAIL_LANG, TEMPLATE } from '../../domain/hiring';
import { closeOutPlan } from '../../domain/jobClose';
import { upcomingRounds } from '../../domain/rounds';
import type { Job, RejectCode } from '../../domain/types';
import { useT } from '../../i18n/i18n';
import { me } from '../../store/session';
import { useStore } from '../../store/store';
import { toastNotSent, trySendTemplate } from '../hiring/emailVars';

/**
 * Closing a job settles its pipeline: everyone still in the process is rejected with one reason ("Position filled"
 * or "Job closed") and their upcoming rounds are cancelled (the panel is told). Candidates holding a sent offer are
 * kept for HR to settle one by one. The rejection email is off unless HR ticks it.
 */
export function CloseJobDialog({ job, onClose }: { job: Job | null; onClose: () => void }) {
  const t = useT();
  const apps = useStore((s) => s.applications);
  const hired = job ? apps.filter((a) => a.jobId === job.id && a.stage === 'hired').length : 0;
  const filled = !!job?.headcount && hired >= job.headcount;
  const [code, setCode] = useState<RejectCode>('job_closed');
  const [notify, setNotify] = useState(false);
  const [notifyCancel, setNotifyCancel] = useState(false);
  useEffect(() => {
    if (job) {
      setCode(filled ? 'filled' : 'job_closed');
      setNotify(false);
      setNotifyCancel(false);
    }
  }, [job, filled]);
  if (!job) return null;
  const plan = closeOutPlan(apps.filter((a) => a.jobId === job.id), new Date());

  const confirm = () => {
    // The rounds about to be cancelled, per candidate (read before closing: the move cancels them).
    const now = new Date();
    const rounds = new Map(plan.reject.map((a) => [a.id, upcomingRounds(a, now).map((iv) => iv.id)]));
    const r = useStore.getState().closeJob(job.id, me(), code);
    if (!r) return;
    const missing = new Set<string>();
    let mailed = 0;
    const send = (tpl: string, appId: string, ivId?: string) => {
      const iv = ivId ? useStore.getState().applications.find((a) => a.id === appId)?.interviews?.find((x) => x.id === ivId) : undefined;
      const res = trySendTemplate(tpl, appId, me(), EMAIL_LANG, iv);
      if (res.sent) mailed++;
      res.missing.forEach((v) => missing.add(v));
    };
    for (const id of r.rejected) {
      // One "interview cancelled" email per cancelled round, then the rejection email (each only when ticked).
      if (notifyCancel) for (const ivId of rounds.get(id) ?? []) send(TEMPLATE.cancelled, id, ivId);
      if (notify) send(TEMPLATE.rejection, id);
    }
    if (missing.size) toastNotSent([...missing]);
    toast(t('jobs.close.done', { n: r.rejected.length, m: r.cancelledRounds }) + (mailed ? ` ${t('pipeline.bulk.mailed', { n: mailed })}` : ''));
    onClose();
  };

  return (
    <Modal
      open
      title={t('jobs.close.title', { title: job.title })}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={BTN_GHOST}>{t('common.cancel')}</button>
          <button type="button" onClick={confirm} className="px-4 py-2 text-sm font-medium text-white rounded-lg shadow-sm bg-red-500 hover:bg-red-600">{t('jobs.close.confirm')}</button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <p data-testid="close-summary" className="text-ink-muted">
          {plan.reject.length === 0 ? t('jobs.close.none') : t('jobs.close.summary', { n: plan.reject.length, m: plan.upcomingRounds })}
        </p>
        {plan.keepOffers.length > 0 && (
          <p role="alert" className="rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 px-3 py-2 text-xs">
            {t('jobs.close.offers', { n: plan.keepOffers.length })}
          </p>
        )}
        {plan.reject.length > 0 && (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-ink-muted">{t('pipeline.reject.category')}</span>
              <select className={FIELD} value={code} onChange={(e) => setCode(e.target.value as RejectCode)}>
                <option value="filled">{t('reject.filled')}</option>
                <option value="job_closed">{t('reject.job_closed')}</option>
              </select>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
              {t('jobs.close.notify')}
            </label>
            {plan.upcomingRounds > 0 && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={notifyCancel} onChange={(e) => setNotifyCancel(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
                {t('jobs.close.notifyCancel', { m: plan.upcomingRounds })}
              </label>
            )}
          </>
        )}
        <p className="text-xs text-ink-muted">{t('jobs.close.hint')}</p>
      </div>
    </Modal>
  );
}
