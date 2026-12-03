import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../components/Modal';
import { strandedBy, type PipelineSetup } from '../../domain/defaultPipeline';
import { jobStageLabel } from '../../domain/pipelineConfig';
import { useLang, useT } from '../../i18n/i18n';
import { useStore } from '../../store/store';

type Props = {
  open: boolean;
  next: PipelineSetup;
  /** Back to editing the default (nothing saved). */
  onCancel: () => void;
  /** Saves the default and writes it onto the ticked jobs (none = save the default only). */
  onConfirm: (jobIds: string[]) => void;
};

/**
 * "Apply to jobs" step after editing the default pipeline: every job that is not closed starts ticked, except jobs HR
 * customized on purpose (Job.pipelineCustomized), which are flagged and start unticked but can be ticked one by one or
 * all at once.
 */
export function ApplyDefaultDialog({ open, next, onCancel, onConfirm }: Props) {
  const t = useT();
  const [lang] = useLang();
  const jobs = useStore((s) => s.jobs);
  const applications = useStore((s) => s.applications);
  const rows = useMemo(
    () => jobs.filter((j) => j.status !== 'closed').map((job) => ({ job, customized: !!job.pipelineCustomized, stranded: strandedBy(job, next, applications) })),
    [jobs, applications, next],
  );
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (open) setTicked(new Set(rows.filter((r) => !r.customized).map((r) => r.job.id)));
    // Only on open: later store changes must not reset the user's ticks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const customized = rows.filter((r) => r.customized);
  const allCustomized = customized.length > 0 && customized.every((r) => ticked.has(r.job.id));
  const toggle = (id: string) => setTicked((cur) => {
    const nextSet = new Set(cur);
    if (nextSet.has(id)) nextSet.delete(id);
    else nextSet.add(id);
    return nextSet;
  });
  const includeCustomized = (on: boolean) => setTicked((cur) => {
    const nextSet = new Set(cur);
    for (const r of customized) {
      if (on) nextSet.add(r.job.id);
      else nextSet.delete(r.job.id);
    }
    return nextSet;
  });
  const chosen = rows.filter((r) => ticked.has(r.job.id)).map((r) => r.job.id);

  return (
    <Modal
      open={open}
      title={t('pipeline.apply.title')}
      onClose={onCancel}
      focusField={false}
      wide
      footer={
        <div className="flex justify-end gap-2 flex-wrap">
          <button type="button" onClick={() => onConfirm([])} className="px-4 py-2 text-sm font-medium border border-line dark:border-dark-line rounded-lg hover:border-primary/50">
            {t('pipeline.apply.saveOnly')}
          </button>
          <button
            type="button"
            disabled={chosen.length === 0}
            onClick={() => onConfirm(chosen)}
            className="px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary-hover rounded-lg shadow-sm disabled:opacity-50 disabled:pointer-events-none"
          >
            {t('pipeline.apply.apply', { n: chosen.length })}
          </button>
        </div>
      }
    >
      <p className="text-ink-muted mb-3">{t('pipeline.apply.hint')}</p>
      {customized.length > 0 && (
        <label className="flex items-center gap-2 text-xs font-semibold mb-2 cursor-pointer">
          <input type="checkbox" checked={allCustomized} onChange={(e) => includeCustomized(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
          {t('pipeline.apply.includeCustomized')}
        </label>
      )}
      {rows.length === 0 ? (
        <p className="text-xs text-ink-muted italic">{t('pipeline.apply.none')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-hairline dark:divide-dark-raised rounded-xl border border-line dark:border-dark-line" aria-label={t('pipeline.apply.title')}>
          {rows.map(({ job, customized: custom, stranded }) => (
            <li key={job.id} data-testid={`apply-${job.id}`} className="px-3 py-2 flex flex-col gap-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={ticked.has(job.id)} onChange={() => toggle(job.id)} aria-label={job.title} className="rounded border-gray-300 text-primary focus:ring-primary" />
                <span className="font-semibold truncate flex-1 min-w-0">{job.title}</span>
                {custom && (
                  <span title={t('pipeline.apply.customizedHint')} className="shrink-0 rounded-full bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-900/40 px-2 py-0.5 text-2xs font-bold">
                    {t('pipeline.apply.customized')}
                  </span>
                )}
                <span className="text-xs text-ink-muted shrink-0 hidden sm:inline">{[job.department, job.location].filter(Boolean).join(' · ')}</span>
              </label>
              {stranded.length > 0 && (
                <p className="text-2xs text-amber-600 pl-6">
                  {t('pipeline.apply.stranded', { stages: stranded.map((x) => `${jobStageLabel(job, x.stage, lang)} (${x.n})`).join(', ') })}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
