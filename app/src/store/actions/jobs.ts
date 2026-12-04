import { copySetup } from '../../domain/defaultPipeline';
import { isPublished } from '../../domain/jobOpenDate';
import { closeOutPlan } from '../../domain/jobClose';
import type { Job } from '../../domain/types';
import { actorOf, logAudit } from './audit';
import type { DemoActions, Env, Get, Set } from './types';

export function jobActions(
  set: Set,
  get: Get,
  env: Env,
): Pick<
  DemoActions,
  'createJob' | 'updateJob' | 'setJobStatus' | 'requestJobApproval' | 'approveJob' | 'rejectJob' | 'setDefaultPipeline' | 'applyPipelineSetup'
  | 'closeJob' | 'dismissFilledBanner'
> {
  const touch = (id: string, change: (j: Job) => Partial<Job>): boolean => {
    if (!get().jobs.some((j) => j.id === id)) return false;
    const updatedAt = env.now();
    set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...change(j), updatedAt } : j)) }));
    return true;
  };
  const statusOf = (id: string) => get().jobs.find((j) => j.id === id)?.status;

  const setJobStatus: DemoActions['setJobStatus'] = (id, status) => {
    const before = statusOf(id);
    const ok = touch(id, (j) => ({ status, ...(status === 'open' && j.status !== 'open' ? { openedAt: env.now() } : {}) }));
    if (ok && before !== status) logAudit(set, get, env.now(), { type: 'job_status_changed', jobId: id, detail: `${before} → ${status}` });
    return ok;
  };

  return {
    createJob(input) {
      const at = env.now();
      const job: Job = {
        ...input, id: env.id('job'), title: input.title.trim(), updatedAt: at,
        // The open date is set when the job is published; drafts and jobs waiting for approval have none.
        ...(isPublished(input.status) ? { openedAt: at } : {}),
        ...(input.status === 'pending_approval' ? { approval: { requestedBy: actorOf(get), requestedAt: at } } : {}),
      };
      set((s) => ({ jobs: [job, ...s.jobs] }));
      logAudit(set, get, at, { type: 'job_created', jobId: job.id, detail: `Job created: ${job.title} (${job.status})` });
      if (job.status === 'pending_approval') logAudit(set, get, at, { type: 'job_approval_requested', jobId: job.id, detail: job.title });
      return job;
    },

    updateJob: (id, patch) =>
      touch(id, () => ({ ...patch, ...(patch.title !== undefined ? { title: patch.title.trim() } : {}) })),

    setJobStatus,

    closeJob(id, by, code) {
      const job = get().jobs.find((j) => j.id === id);
      if (!job || job.status === 'closed' || job.status === 'draft' || job.status === 'pending_approval') return null;
      const plan = closeOutPlan(get().applications.filter((a) => a.jobId === id), new Date(env.now()));
      // Everyone still in the process is rejected with the same reason (their upcoming rounds are cancelled by the
      // move); candidates who already hold a sent offer stay for HR to settle one by one.
      const rejected = plan.reject.filter((a) => get().moveStage(a.id, 'rejected', by, undefined, undefined, { code }));
      setJobStatus(id, 'closed');
      return { rejected: rejected.map((a) => a.id), keptOffers: plan.keepOffers.map((a) => a.id), cancelledRounds: plan.upcomingRounds };
    },

    dismissFilledBanner: (id, hired) => touch(id, () => ({ filledBannerDismissedAt: hired })),

    setDefaultPipeline(setup) {
      set({ defaultPipeline: copySetup(setup) });
      logAudit(set, get, env.now(), { type: 'settings_updated', detail: `Default pipeline: ${setup.pipeline.join(' → ')}` });
    },

    // No activity type covers pipeline settings, so applying the default to jobs is not logged per job.
    applyPipelineSetup(jobIds, setup) {
      let n = 0;
      for (const id of new Set(jobIds)) if (touch(id, () => ({ ...copySetup(setup, () => env.id('r')), pipelineCustomized: undefined }))) n++;
      return n;
    },

    requestJobApproval(id) {
      if (statusOf(id) !== 'draft') return false;
      const at = env.now();
      touch(id, () => ({ status: 'pending_approval', approval: { requestedBy: actorOf(get), requestedAt: at } }));
      logAudit(set, get, at, { type: 'job_approval_requested', jobId: id, detail: 'draft → pending_approval' });
      return true;
    },

    approveJob(id) {
      if (statusOf(id) !== 'pending_approval') return false;
      const at = env.now();
      touch(id, (j) => ({
        status: 'open', openedAt: at,
        approval: { requestedBy: j.approval?.requestedBy ?? actorOf(get), requestedAt: j.approval?.requestedAt ?? at, decidedBy: actorOf(get), decidedAt: at },
      }));
      logAudit(set, get, at, { type: 'job_approved', jobId: id, detail: 'pending_approval → open' });
      return true;
    },

    rejectJob(id, reason) {
      const why = reason.trim();
      if (!why || statusOf(id) !== 'pending_approval') return false;
      const at = env.now();
      touch(id, (j) => ({
        status: 'draft',
        approval: { requestedBy: j.approval?.requestedBy ?? actorOf(get), requestedAt: j.approval?.requestedAt ?? at, decidedBy: actorOf(get), decidedAt: at, rejectedReason: why },
      }));
      logAudit(set, get, at, { type: 'job_rejected', jobId: id, detail: why });
      return true;
    },
  };
}
