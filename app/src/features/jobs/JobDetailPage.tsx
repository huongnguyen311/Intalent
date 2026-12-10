import { useState } from 'react';
import { showFilledBanner } from '../../domain/jobClose';
import { useNavigate, useParams } from 'react-router-dom';
import { AppLayout } from '../../components/AppLayout';
import { BackButton } from '../../components/BackButton';
import { NotFoundState } from '../../components/NotFoundState';
import { campaignJobIds } from '../../domain/campaigns';
import { userName } from '../../domain/users';
import { isFixtureMode } from '../../data/fixtureMockup';
import { useT, type TKey } from '../../i18n/i18n';
import { can, jobsInScope } from '../../domain/permissions';
import { useMe } from '../../store/session';
import { useStore } from '../../store/store';
import { fullDate } from '../jds/format';
import { PipelineWorkspace } from '../pipeline/PipelineWorkspace';
import { JobDetailsTab } from './JobDetailsTab';
import { CampaignsTab, CandidatesTab } from './JobTabs';
import { ago, editorPath } from './jobForm';
import { useJobActions } from './useJobActions';

const SECONDARY =
  'h-10 px-5 bg-white dark:bg-dark-raised border border-line dark:border-dark-line text-slate-700 dark:text-white text-sm font-bold rounded-full shadow-sm hover:border-primary/50 transition-colors flex items-center gap-2 whitespace-nowrap';
const PRIMARY =
  'h-10 px-5 bg-brand-accent hover:bg-brand-strong text-white text-sm font-bold rounded-full shadow-lg shadow-orange-500/20 transition-colors flex items-center gap-2 whitespace-nowrap';

type JobTab = 'details' | 'pipeline' | 'candidates' | 'campaigns';
const TABS: Array<[JobTab, TKey, string]> = [
  // App only: the mockup has no Details tab, so `?fixture=mockup` keeps its three tabs.
  ['details', 'jobs.tab.details', 'description'],
  ['pipeline', 'jobs.tab.pipeline', 'view_kanban'],
  ['candidates', 'jobs.tab.candidates', 'group'],
  ['campaigns', 'jobs.tab.campaigns', 'campaign'],
];

export function JobDetailPage() {
  const t = useT();
  const navigate = useNavigate();
  const { id } = useParams();
  const user = useMe();
  const job = useStore((s) => jobsInScope(user, s.jobs).find((j) => j.id === id));
  const canEdit = can(user, 'job.edit');
  const users = useStore((s) => s.users);
  const fixture = isFixtureMode();
  // A job waiting for approval opens on Details, so the approver reads it before "Approve & publish" / "Send back";
  // so does a job with no applicants yet (an empty board says nothing). Jobs with people in them open on the pipeline.
  const hasApplicants = useStore((s) => s.applications.some((a) => a.jobId === id));
  const [tab, setTab] = useState<JobTab>(() => (!fixture && (job?.status === 'pending_approval' || !hasApplicants) ? 'details' : 'pipeline'));
  // Tab counts (app only; the mockup's tabs are plain labels).
  const counts = {
    candidates: useStore((s) => s.applications.filter((a) => a.jobId === id).length),
    campaigns: useStore((s) => s.campaigns.filter((c) => !!id && campaignJobIds(c, { jobs: s.jobs, applications: s.applications }).includes(id)).length),
  };
  const { actionsFor, dialog, close } = useJobActions();
  const hired = useStore((s) => s.applications.filter((a) => a.jobId === id && a.stage === 'hired').length);

  if (!job) {
    // A job that exists but is outside the user's scope is "no access", not "not found".
    const exists = useStore.getState().jobs.some((j) => j.id === id);
    return (
      <AppLayout title={t('nav.jobs')}>
        <NotFoundState
          icon={exists ? 'lock' : 'search_off'}
          message={t(exists ? 'jobs.detail.noAccess' : 'jobs.detail.notFound')}
          backTo="/jobs"
          backLabel={t('jobs.detail.back')}
        />
      </AppLayout>
    );
  }

  const actions = actionsFor(job);
  const approval = job.approval;
  const asked = approval ? ago(approval.requestedAt) : undefined;

  return (
    // The header reads "Jobs / <job title>" in the app, so it says which job this is; the fixture keeps the mockup subtitle.
    <AppLayout title={t('nav.jobs')} subtitle={fixture ? t('jobs.subtitle') : `${t('nav.jobs')} / ${job.title}`}>
      <div className="min-h-full bg-gray-50 dark:bg-dark-canvas">
        <div className="p-4 sm:p-8 max-w-[1400px] mx-auto space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <BackButton label={t('jobs.detail.back')} onClick={() => navigate('/jobs')} />
              <div>
                <h1 className="ty-title text-[22px] font-bold tracking-tight text-ink dark:text-white mb-1">{job.title}</h1>
                <p className="text-ink-muted text-sm flex items-center gap-3 flex-wrap">
                  <span>{t('jobs.detail.meta', { department: job.department, location: job.location, level: job.level })}</span>
                  <span>• {job.openedAt ? t('jobs.detail.opened', { date: fullDate(job.openedAt) }) : t('jobs.detail.notPublished')}</span>
                </p>
              </div>
            </div>
            {(canEdit || actions.length > 0) && <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <button onClick={() => navigate(editorPath('edit', job.id), { state: { from: `/jobs/${job.id}` } })} className={SECONDARY}>
                  <span className="material-symbols-outlined text-[18px]">edit</span>{t('jobs.menu.edit')}
                </button>
              )}
              {actions.map((a) => (
                <button key={a.id} onClick={a.run} className={a.primary ? PRIMARY : SECONDARY}>
                  <span className="material-symbols-outlined text-[18px]">{a.icon}</span>{a.label}
                </button>
              ))}
            </div>}
          </div>

          {job.status === 'pending_approval' && approval && asked && (
            <div role="status" className="flex items-center gap-2 p-3 rounded-xl bg-violet-50 text-violet-700 text-sm">
              <span className="material-symbols-outlined text-[18px]">hourglass_top</span>
              {t('jobs.approval.pending', { name: userName(users, approval.requestedBy), when: t(`jobs.ago.${asked.unit}`, { n: asked.n }) })}
            </div>
          )}
          {!fixture && canEdit && showFilledBanner(job, hired) && (
            <div role="status" data-testid="filled-banner" className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-emerald-50 text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-200 text-sm">
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">task_alt</span>
              <span className="flex-1">{t('jobs.filled.banner', { n: hired, total: job.headcount ?? 0 })}</span>
              <button type="button" onClick={() => close(job)} className={PRIMARY}>{t('jobs.filled.close')}</button>
              <button type="button" onClick={() => useStore.getState().dismissFilledBanner(job.id, hired)} className={SECONDARY}>{t('jobs.filled.later')}</button>
            </div>
          )}
          {job.status === 'draft' && approval?.rejectedReason && approval.decidedBy && (
            <div role="alert" className="flex items-center gap-2 p-3 rounded-xl bg-red-50 text-red-700 text-sm">
              <span className="material-symbols-outlined text-[18px]">undo</span>
              {t('jobs.approval.rejected', { name: userName(users, approval.decidedBy), reason: approval.rejectedReason })}
            </div>
          )}

          <div role="tablist" className="ui-tabs flex gap-8 border-b border-line dark:border-dark-raised">
            {TABS.filter(([key]) => !fixture || key !== 'details').map(([key, label, icon]) => (
              <button
                key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                className={`ui-tab ty-tab pb-3 text-sm font-bold border-b-2 transition-colors ${tab === key ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-slate-800'}`}
              >
                {!fixture && <span aria-hidden="true" className="material-symbols-outlined">{icon}</span>}
                {t(label)}
                {!fixture && key !== 'pipeline' && key !== 'details' && <span aria-hidden="true" className="ui-tab-count">{counts[key]}</span>}
              </button>
            ))}
          </div>

          {tab === 'details' && <JobDetailsTab job={job} />}
          {tab === 'pipeline' && <PipelineWorkspace job={job} />}
          {tab === 'candidates' && <CandidatesTab job={job} />}
          {tab === 'campaigns' && <CampaignsTab job={job} />}
        </div>
      </div>
      {dialog}
    </AppLayout>
  );
}
