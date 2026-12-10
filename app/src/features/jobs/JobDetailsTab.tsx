import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PriorityBadge } from '../../components/PriorityBadge';
import { salaryRange } from '../../domain/hiring';
import { priorityOf } from '../../domain/jobUrgency';
import { can } from '../../domain/permissions';
import type { Job } from '../../domain/types';
import { userName } from '../../domain/users';
import { useT, type TKey } from '../../i18n/i18n';
import { useMe } from '../../store/session';
import { useStore } from '../../store/store';
import { JobPostBody } from '../careers/JobPostBody';
import { fullDate } from '../jds/format';
import { JobStatusBadge } from './JobBits';

const CARD = 'bg-white dark:bg-dark-surface rounded-xl border border-line dark:border-dark-raised p-6 shadow-sm';
const CARD_TITLE = 'text-base font-bold text-ink dark:text-white mb-4';
const POST_HEADING = 'text-sm font-bold text-ink dark:text-white mt-6 mb-2 first:mt-0';

/** One label / value row of a facts card; empty values show a dash so a reviewer sees the field was left blank. */
function Fact({ label, children }: { label: string; children?: ReactNode }) {
  const empty = children === undefined || children === null || children === '' || (Array.isArray(children) && children.length === 0);
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2 text-sm">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-ink dark:text-white font-medium min-w-0 break-words">{empty ? '—' : children}</dd>
    </div>
  );
}

function FactCard({ title, children }: { title: TKey; children: ReactNode }) {
  const t = useT();
  return (
    <section className={CARD} aria-label={t(title)}>
      <h2 className={CARD_TITLE}>{t(title)}</h2>
      <dl className="divide-y divide-hairline dark:divide-dark-raised">{children}</dl>
    </section>
  );
}

/**
 * Read-only view of everything the job editor holds: the job post as candidates read it, plus the internal facts
 * (openings, pay, planning, hiring team). Lets a Recruitment Lead review a job before "Approve & publish" without
 * opening the editor.
 */
export function JobDetailsTab({ job }: { job: Job }) {
  const t = useT();
  const me = useMe();
  const users = useStore((s) => s.users);
  const jd = useStore((s) => s.jds.find((j) => j.id === job.jdId));
  const campaign = useStore((s) => (job.campaignId ? s.campaigns.find((c) => c.id === job.campaignId) : undefined));
  const names = (ids: string[] | undefined) => (ids ?? []).map((id) => userName(users, id)).join(', ');
  const salary = salaryRange(job);
  const priority = priorityOf(job);

  return (
    <div data-testid="job-details" className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
      <section className={`${CARD} text-sm text-slate-700 dark:text-gray-300 leading-relaxed`} aria-label={t('jobs.details.post')}>
        <h2 className={CARD_TITLE}>{t('jobs.details.post')}</h2>
        <JobPostBody job={job} jd={jd} headingClass={POST_HEADING} scope="app" />
        {(job.questions?.length ?? 0) > 0 && (
          <div>
            <h3 className={POST_HEADING}>{t('jobs.drawer.questions')}</h3>
            <ol className="list-decimal pl-5 space-y-1">
              {job.questions!.map((q) => (
                <li key={q.id}>{q.label}{q.required && <>{' '}<span className="text-xs text-ink-muted">({t('jobs.drawer.required')})</span></>}</li>
              ))}
            </ol>
          </div>
        )}
      </section>

      <div className="flex flex-col gap-6">
        <FactCard title="jobs.drawer.step.details">
          <Fact label={t('jobs.col.status')}><JobStatusBadge status={job.status} /></Fact>
          <Fact label={t('jobs.drawer.jd')}>
            {jd && (can(me, 'jd.edit') ? <Link to={`/jds/${jd.id}`} className="text-primary hover:underline">{jd.title}</Link> : jd.title)}
          </Fact>
          <Fact label={t('jobs.drawer.department')}>{job.department}</Fact>
          <Fact label={t('jobs.drawer.level')}>{job.level}</Fact>
          <Fact label={t('jobs.drawer.headcount')}>{job.headcount ? String(job.headcount) : ''}</Fact>
          <Fact label={t('jobs.drawer.location')}>{job.location}</Fact>
          <Fact label={t('jobs.drawer.workplace')}>{job.workplace ? t(`workplace.${job.workplace}`) : ''}</Fact>
          <Fact label={t('jobs.drawer.employment')}>{job.employment}</Fact>
        </FactCard>

        <FactCard title="jobs.drawer.step.requirements">
          <Fact label={t('jobs.drawer.minYears')}>{job.minYears ? t('jobs.req.years', { n: job.minYears }) : ''}</Fact>
          <Fact label={t('jobs.drawer.education')}>{job.education && job.education !== 'any' ? t(`education.${job.education}`) : ''}</Fact>
        </FactCard>

        <FactCard title="jobs.section.compensation">
          <Fact label={t('jobs.drawer.salary')}>{salary}</Fact>
          {salary && <Fact label={t('jobs.details.salaryVisibility')}>{t(job.showSalary ? 'jobs.details.salaryShown' : 'jobs.details.salaryHidden')}</Fact>}
        </FactCard>

        <FactCard title="jobs.details.planning">
          <Fact label={t('jobs.drawer.priority')}>{priority === 'normal' ? t('priority.normal') : <PriorityBadge priority={priority} reason={job.urgencyReason} />}</Fact>
          {job.urgencyReason && <Fact label={t('jobs.drawer.urgencyReason')}>{job.urgencyReason}</Fact>}
          <Fact label={t('jobs.drawer.targetDate')}>{job.targetHiringDate ? fullDate(job.targetHiringDate) : ''}</Fact>
          <Fact label={t('jobs.drawer.campaign')}>
            {campaign ? (can(me, 'campaign') ? <Link to={`/campaigns/${campaign.id}`} className="text-primary hover:underline">{campaign.name}</Link> : campaign.name) : t('jobs.drawer.campaignNone')}
          </Fact>
        </FactCard>

        <FactCard title="jobs.section.team">
          <Fact label={t('jobs.drawer.manager')}>{job.hiringManager ? userName(users, job.hiringManager) : ''}</Fact>
          <Fact label={t('jobs.drawer.recruiters')}>{names(job.collaborators)}</Fact>
          <Fact label={t('jobs.drawer.interviewers')}>{names(job.interviewers)}</Fact>
        </FactCard>
      </div>
    </div>
  );
}
