import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Modal } from '../../components/Modal';
import { useT } from '../../i18n/i18n';
import type { Job } from '../../domain/types';
import { useCan } from '../../store/session';
import { useStore } from '../../store/store';
import { Board } from './Board';
import { PipelineConfigDrawer } from './PipelineConfigDrawer';
import { EMPTY_QUERY, PipelineHeader, type PipelineQuery, type PipelineView } from './PipelineHeader';

type Props = {
  /** One job's pipeline; omit for "All jobs" (every job in `switchable`). */
  job?: Job;
  /** Jobs offered by the job filter (and shown together under "All jobs"). */
  switchable?: Job[];
  /** Picks a job; '' = All jobs. `configure` opens that job's Pipeline settings once it is on screen. */
  onSwitch?: (jobId: string, opts?: { configure?: boolean }) => void;
};

/** Header (search, job filter, view toggle) plus the board or list. Mount with `key` per job so the search starts clean. */
export function PipelineWorkspace({ job, switchable, onSwitch }: Props) {
  const applications = useStore((s) => s.applications);
  const [query, setQuery] = useState<PipelineQuery>(EMPTY_QUERY);
  const [view, setView] = useState<PipelineView>('kanban');
  const t = useT();
  const [params, setParams] = useSearchParams();
  // Arriving from "All jobs" settings (?config=1) opens this job's settings straight away.
  const [configOpen, setConfigOpen] = useState(() => !!job && params.get('config') === '1');
  useEffect(() => {
    if (params.get('config') !== '1') return;
    const next = new URLSearchParams(params);
    next.delete('config');
    setParams(next, { replace: true });
  }, [params, setParams]);
  const [pickOpen, setPickOpen] = useState(false);
  // Rounds, SLA and automation belong to one job; on "All jobs" the button first asks which job.
  const userCan = useCan();
  const canConfigure = userCan('job.edit');
  // The workspace default pipeline (new jobs start from it) is for Recruitment Leads and Super Admins only.
  const canDefault = !job && userCan('pipeline.default');
  const [defaultOpen, setDefaultOpen] = useState(false);
  const configure = job && canConfigure ? () => setConfigOpen(true) : undefined;
  const configurable = (switchable ?? []).filter((j) => j.status !== 'closed');
  const pickJob = !job && ((canConfigure && onSwitch && configurable.length) || canDefault) ? () => setPickOpen(true) : undefined;
  const scope = useMemo(() => new Set((job ? [job] : switchable ?? []).map((j) => j.id)), [job, switchable]);
  const empty = useMemo(() => !applications.some((a) => scope.has(a.jobId)), [applications, scope]);
  // "All jobs" also filters by source and minimum AI score; the choices are the sources seen in scope.
  const sources = useMemo(
    () => (job ? undefined : [...new Set(applications.filter((a) => scope.has(a.jobId)).map((a) => a.source))].sort((a, b) => a.localeCompare(b))),
    [job, applications, scope],
  );
  return (
    <>
      <PipelineHeader job={job} switchable={switchable} onSwitch={onSwitch} query={query} onQuery={setQuery} view={view} onView={setView} empty={empty} onConfigure={configure ?? pickJob} sources={sources} />
      <Board job={job} jobs={switchable} filter={query} view={view} onConfigure={configure} />
      {job && configure && <PipelineConfigDrawer job={job} open={configOpen} onClose={() => setConfigOpen(false)} />}
      {pickJob && (
        <Modal open={pickOpen} title={t('pipeline.config.pickTitle')} onClose={() => setPickOpen(false)} focusField={false} wide>
          <p className="text-ink-muted mb-3">{t('pipeline.config.pickHint')}</p>
          <ul className="flex flex-col gap-1 max-h-[50vh] overflow-y-auto custom-scrollbar" aria-label={t('pipeline.config.pickTitle')}>
            {canDefault && (
              <li className="border-b border-line dark:border-dark-raised pb-1 mb-1">
                <button
                  type="button"
                  onClick={() => { setPickOpen(false); setDefaultOpen(true); }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-background-light dark:hover:bg-white/5 flex items-center justify-between gap-3"
                >
                  <span className="font-semibold truncate flex items-center gap-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-primary">account_tree</span>
                    {t('pipeline.config.defaultEntry')}
                  </span>
                  <span className="text-xs text-ink-muted shrink-0">{t('pipeline.config.defaultEntryHint')}</span>
                </button>
              </li>
            )}
            {(canConfigure && onSwitch ? configurable : []).map((j) => (
              <li key={j.id}>
                <button
                  type="button"
                  onClick={() => { setPickOpen(false); onSwitch!(j.id, { configure: true }); }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-background-light dark:hover:bg-white/5 flex items-center justify-between gap-3"
                >
                  <span className="font-semibold truncate">{j.title}</span>
                  <span className="text-xs text-ink-muted shrink-0">{[j.department, j.location].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {canDefault && <PipelineConfigDrawer open={defaultOpen} onClose={() => setDefaultOpen(false)} />}
    </>
  );
}
