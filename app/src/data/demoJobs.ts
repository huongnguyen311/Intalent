import { evaluateApplication, requirementsForJob } from '../domain/aiEvaluation';
import { creditedCampaign } from '../domain/campaigns';
import { STANDARD_SLA } from '../domain/defaultPipeline';
import { isPublished, jobStartedAt } from '../domain/jobOpenDate';
import { jobPostFromJd } from '../domain/jobPost';
import type { Activity, Application, DemoState, Jd, Job, Stage } from '../domain/types';
import { skillsExperienceOf, structuredBody } from './jobPosts';
import { fitsJob } from './titleFit';

/**
 * Ten more jobs so the Jobs list shows every state it can draw: each status, each priority,
 * overdue, a sent-back draft, with and without a campaign, 0 to many applicants, and a second page.
 * Added after the rest of the seed and draws no rng, so the existing jobs, applicants and scores stay the same.
 */
/** Every demo job runs the workspace default (the InApps process, standard SLAs); job-9 shortens its offer window. */
const SLA: Job['stageSla'] = STANDARD_SLA;
const MIL = 1_000_000;

type Plan = {
  job: Omit<Job, 'stageSla' | 'openedAt' | 'targetHiringDate' | 'employment'> & { openedDaysAgo: number; dueInDays?: number; updatedDaysAgo?: number };
  /**
   * Stages of the applicants to add; `pick` takes the best- or worst-matching candidates for the JD. `withdrew`: the
   * indexes (into `stages`) of Rejected applicants who withdrew themselves (reason "other").
   */
  apps?: { stages: Stage[]; pick: 'best' | 'worst' | 'any'; withdrew?: number[] };
  /** Overrides on the standard SLA (a job HR tuned on purpose). */
  sla?: Job['stageSla'];
};

const PLANS: Plan[] = [
  {
    job: { id: 'job-8', jdId: 'jd-2026-002', title: 'Junior Frontend Developer', status: 'open', department: 'Engineering', location: 'Ho Chi Minh City', level: 'Junior',
      workplace: 'onsite', headcount: 3, hiringPriority: 'normal', salaryMin: 15 * MIL, salaryMax: 25 * MIL, currency: 'VND', showSalary: true,
      hiringManager: 'u-thu', collaborators: ['u-tien', 'u-huy'], campaignId: 'camp-1', minYears: 1, openedDaysAgo: 30, dueInDays: 50 },
    apps: { stages: ['new', 'screening', 'assessment', 'assessment', 'offer', 'hired'], pick: 'best' },
  },
  {
    job: { id: 'job-9', jdId: 'jd-2026-005', title: 'Backend Engineer (Node.js)', status: 'open', department: 'Engineering', location: 'Ho Chi Minh City', level: 'Middle',
      workplace: 'hybrid', headcount: 2, hiringPriority: 'critical', urgencyReason: 'The client’s payments launch is in 3 weeks; two backend seats on the squad are still empty.',
      salaryMin: 30 * MIL, salaryMax: 45 * MIL, currency: 'VND', showSalary: true, hiringManager: 'u-nam', collaborators: ['u-tien', 'u-linh'],
      minYears: 3, openedDaysAgo: 40, dueInDays: -3 },
    apps: { stages: ['new', 'new', 'screening', 'screening', 'assessment', 'assessment', 'final_interview', 'rejected'], pick: 'any' },
    // A critical hire: offers must go out within 3 days (the demo's "customized" job, see buildSeed).
    sla: { offer: 3 },
  },
  {
    job: { id: 'job-10', jdId: 'jd-2026-008', title: 'Project Manager (Offshore Delivery)', status: 'on_hold', department: 'Delivery', location: 'Ho Chi Minh City', level: 'Manager',
      workplace: 'hybrid', headcount: 1, hiringPriority: 'high', urgencyReason: 'Paused until Acme SaaS signs the next phase of the contract.',
      salaryMin: 60 * MIL, salaryMax: 90 * MIL, currency: 'VND', showSalary: false, hiringManager: 'u-thu', collaborators: ['u-hoa', 'u-huy'],
      openedDaysAgo: 55, dueInDays: 30, updatedDaysAgo: 6 },
    apps: { stages: ['screening', 'interview', 'rejected'], pick: 'any' },
  },
  {
    job: { id: 'job-11', jdId: 'jd-2026-007', title: 'UI/UX Designer', status: 'draft', department: 'Design', location: 'Ho Chi Minh City', level: 'Middle',
      workplace: 'hybrid', headcount: 1, hiringPriority: 'normal', hiringManager: 'u-thu', collaborators: ['u-tien'],
      openedDaysAgo: 2, dueInDays: 75, updatedDaysAgo: 0 },
  },
  {
    job: { id: 'job-12', jdId: 'jd-2026-001', title: 'Flutter Developer Intern', status: 'draft', department: 'Engineering', location: 'Da Nang', level: 'Intern',
      workplace: 'onsite', headcount: 4, hiringPriority: 'normal', salaryMin: 5 * MIL, salaryMax: 7 * MIL, currency: 'VND', showSalary: true,
      hiringManager: 'u-thu', collaborators: ['u-linh'], campaignId: 'camp-4', openedDaysAgo: 8, dueInDays: 90, updatedDaysAgo: 1,
      approval: { requestedBy: 'u-linh', requestedAt: '', decidedBy: 'u-hoa', decidedAt: '', rejectedReason: 'Allowance is below the intern policy; raise it to at least 6M VND.' } },
  },
  {
    job: { id: 'job-13', jdId: 'jd-2026-006', title: 'QA Engineer (Manual & Automation)', status: 'open', department: 'QA', location: 'Ho Chi Minh City', level: 'Junior',
      workplace: 'onsite', headcount: 1, hiringPriority: 'normal', salaryMin: 14 * MIL, salaryMax: 20 * MIL, currency: 'VND', showSalary: false,
      hiringManager: 'u-thu', collaborators: ['u-tien', 'u-tam'], openedDaysAgo: 45, dueInDays: 20 },
    apps: { stages: ['screening', 'rejected'], pick: 'any' },
  },
  {
    job: { id: 'job-14', jdId: 'jd-2026-001', title: 'Senior Mobile Engineer (Flutter)', status: 'open', department: 'Engineering', location: 'Da Nang', level: 'Senior',
      workplace: 'hybrid', headcount: 1, hiringPriority: 'urgent', urgencyReason: 'Replacing the mobile lead who leaves next month.',
      salaryMin: 60 * MIL, salaryMax: 85 * MIL, currency: 'VND', showSalary: true, hiringManager: 'u-nam', collaborators: ['u-linh', 'u-tien'],
      campaignId: 'camp-2', minYears: 5, openedDaysAgo: 18, dueInDays: 10 },
    apps: { stages: ['new', 'screening', 'screening', 'rejected'], pick: 'worst' },
  },
  {
    job: { id: 'job-15', jdId: 'jd-2026-003', title: 'Solution Architect', status: 'closed', department: 'Engineering', location: 'Remote', level: 'Lead',
      workplace: 'remote', headcount: 1, hiringPriority: 'high', salaryMin: 60 * MIL, salaryMax: 90 * MIL, currency: 'VND', showSalary: false,
      hiringManager: 'u-nam', collaborators: ['u-huy'], openedDaysAgo: 120, dueInDays: -30, updatedDaysAgo: 25 },
    apps: { stages: ['hired', 'rejected', 'rejected', 'rejected'], pick: 'any', withdrew: [3] },
  },
  {
    job: { id: 'job-16', jdId: 'jd-2026-002', title: 'Frontend Team Lead', status: 'pending_approval', department: 'Engineering', location: 'Ho Chi Minh City', level: 'Lead',
      workplace: 'hybrid', headcount: 1, hiringPriority: 'high', salaryMin: 55 * MIL, salaryMax: 75 * MIL, currency: 'VND', showSalary: true,
      hiringManager: 'u-thu', collaborators: ['u-tien', 'u-huy'], campaignId: 'camp-1', openedDaysAgo: 3, dueInDays: 60, updatedDaysAgo: 3,
      approval: { requestedBy: 'u-tien', requestedAt: '' } },
  },
  {
    job: { id: 'job-17', jdId: 'jd-2026-005', title: 'Backend Engineer – Payments', status: 'open', department: 'Engineering', location: 'Ho Chi Minh City', level: 'Senior',
      workplace: 'hybrid', headcount: 1, hiringPriority: 'normal', salaryMin: 40 * MIL, salaryMax: 60 * MIL, currency: 'VND', showSalary: true,
      hiringManager: 'u-nam', collaborators: ['u-tien'], minYears: 4, openedDaysAgo: 1, dueInDays: 60 },
  },
];

export const DEMO_JOB_IDS = new Set(PLANS.map((p) => p.job.id));

type ExtraJd = Omit<Jd, 'body' | 'skillsExperience' | 'status' | 'createdAt' | 'updatedAt'> & Required<Pick<Jd, 'summary' | 'responsibilities' | 'mustHave' | 'niceToHave'>>;
/** JDs for the QA, Design and Delivery roles an outsourcing team also hires (the base seed's four JDs are all dev / marketing). */
const EXTRA_JDS: ExtraJd[] = [
  {
    id: 'jd-2026-006', code: 'JD-2026-006', title: 'QA Engineer (Manual & Automation)', client: 'Acme SaaS', department: 'QA',
    domains: ['SaaS', 'B2B Sales Technology'],
    skills: ['Manual Testing', 'API Testing', 'Postman', 'Playwright', 'Jira', 'SQL', 'CI/CD'],
    criticalSkills: ['Manual Testing', 'API Testing'],
    summary: 'Join the dedicated squad we run for Acme SaaS, a US sales-software company, and own the quality of their web app and public API.',
    responsibilities: [
      'Write test cases from user stories and run regression before every release',
      'Test REST APIs with Postman and log clear, reproducible bugs in Jira',
      'Grow the Playwright end-to-end suite and keep it green in CI',
      'Join sprint planning and demos with the client’s product owner',
    ],
    aboutTeam: 'A squad of 7 (4 developers, 2 QA, 1 BA) working in the client’s sprints, with a short daily call with their team in the US.',
    mustHave: ['1+ year of software testing', 'Solid test-case design (boundary values, equivalence classes)', 'API testing with Postman', 'Intermediate English for written bug reports'],
    niceToHave: ['Playwright or Cypress', 'ISTQB Foundation', 'Basic SQL'],
    seniority: 'Junior', minYears: 1, english: 'Intermediate', location: 'Ho Chi Minh City', workingModel: 'Onsite', education: 'college',
    languages: [], certifications: ['ISTQB Foundation (a plus)'],
  },
  {
    id: 'jd-2026-007', code: 'JD-2026-007', title: 'UI/UX Designer', client: '', department: 'Design',
    domains: ['Healthcare', 'E-commerce'],
    skills: ['Figma', 'Prototyping', 'User Research', 'Design Systems', 'Wireframing'],
    criticalSkills: ['Figma'],
    summary: 'Design web and mobile products for our overseas clients, from the first workshop to the hand-off to developers.',
    responsibilities: [
      'Run discovery workshops with clients and turn them into user flows and wireframes',
      'Design high-fidelity screens and clickable prototypes in Figma',
      'Build and maintain design systems the delivery teams reuse',
      'Review the built screens with developers and QA before release',
    ],
    aboutTeam: 'The InApps design team: 6 designers shared across client projects, working closely with BAs and developers.',
    mustHave: ['2+ years designing web or mobile products', 'A portfolio with shipped work', 'Strong Figma skills (auto layout, components)', 'Intermediate English to present designs to clients'],
    niceToHave: ['Usability testing', 'Healthcare or e-commerce projects', 'Basic HTML / CSS'],
    seniority: 'Middle', minYears: 2, english: 'Intermediate', location: 'Ho Chi Minh City', workingModel: 'Hybrid', education: 'bachelor',
    languages: [], certifications: [],
  },
  {
    id: 'jd-2026-008', code: 'JD-2026-008', title: 'Project Manager (Offshore Delivery)', client: 'Acme SaaS', department: 'Delivery',
    domains: ['SaaS'],
    skills: ['Scrum', 'Jira', 'Confluence', 'Risk Management', 'Kanban'],
    criticalSkills: ['Scrum'],
    summary: 'Run the offshore delivery team we build for Acme SaaS: scope, plan, budget and the weekly relationship with the client.',
    responsibilities: [
      'Plan releases and sprints with the client’s product owner',
      'Track scope, budget and risks and report them weekly to the client',
      'Lead a team of 10–12 developers, QA and BA in Vietnam',
      'Handle change requests and keep the contract and the backlog in line',
    ],
    aboutTeam: 'Part of the InApps Delivery unit, reporting to the Delivery Manager.',
    mustHave: ['3+ years managing software projects for overseas clients', 'Hands-on Scrum', 'Fluent English for daily client calls', 'Experience with fixed-price and time-and-material contracts'],
    niceToHave: ['PMP or PSM I', 'A technical background (developer or QA)', 'US or Australian clients'],
    seniority: 'Lead', minYears: 3, english: 'Fluent', location: 'Ho Chi Minh City', workingModel: 'Hybrid', education: 'bachelor',
    languages: [], certifications: ['PMP or PSM I (a plus)'],
  },
];
const extraJd = (d: ExtraJd): Jd => ({
  ...d, status: 'Published', createdAt: '2026-09-15', updatedAt: '2026-09-15',
  body: structuredBody(d.title, d.skills, d), skillsExperience: skillsExperienceOf(d),
});

/** The seed without the demo jobs, for tests written against the 7 core jobs (all on the list's first page). */
export const withoutDemoJobs = (s: DemoState): DemoState => ({
  ...s,
  jobs: s.jobs.filter((j) => !DEMO_JOB_IDS.has(j.id)),
  applications: s.applications.filter((a) => !DEMO_JOB_IDS.has(a.jobId)),
});

/** Who added the demo applicants: the recruiting desk, Tiên most often. */
const STAFF = ['u-huy', 'u-tien', 'u-linh', 'u-tien', 'u-chau', 'u-tien'];

/**
 * Applicants for open seeded jobs that would otherwise show an empty bar (the showcase job and the newest demo job).
 * Draft / pending / closed jobs stay empty: candidates can only be added to open jobs.
 */
const EXTRA_APPS: Record<string, NonNullable<Plan['apps']>> = {
  'job-7': { stages: ['new', 'new', 'screening', 'screening', 'interview', 'rejected'], pick: 'best' },
  'job-17': { stages: ['new', 'new', 'screening'], pick: 'any' },
  // A hire on an open job with an accepted offer, not handed off yet, so the hand-off can be tried (the other open-job hire is done).
  'job-9': { stages: ['hired'], pick: 'best' },
};

/**
 * Vietnamese wording of the seeded application questions (by question id), so the careers form in Vietnamese does not
 * show English questions. Only fills a missing `labelVi`; no rng.
 */
const QUESTION_VI: Record<string, string> = {
  'q-notice': 'Thời gian báo nghỉ việc của bạn là bao lâu?',
  'q-onsite': 'Bạn có thể làm việc tại văn phòng 3 ngày mỗi tuần không?',
  'q-lead': 'Bạn đã từng quản lý bao nhiêu kỹ sư?',
  'q-english': 'Bạn có thoải mái làm việc bằng tiếng Anh hằng ngày không?',
};
const withQuestionVi = (j: Job): Job =>
  j.questions?.some((q) => !q.labelVi && QUESTION_VI[q.id])
    ? { ...j, questions: j.questions.map((q) => (q.labelVi || !QUESTION_VI[q.id] ? q : { ...q, labelVi: QUESTION_VI[q.id] })) }
    : j;

/** `records` adds the interview / offer records the seed gives every application at those stages. */
export function withDemoJobs(base: DemoState, now: number, records: (apps: Application[], jobs: Job[]) => Application[] = (a) => a): DemoState {
  const s: DemoState = { ...base, jds: [...base.jds, ...EXTRA_JDS.filter((d) => !base.jds.some((x) => x.id === d.id)).map(extraJd)] };
  const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();
  const jobs: Job[] = [];
  const apps: Application[] = [];
  const activities: Activity[] = [];
  const used = new Set<string>();
  let n = 0;
  /** When each planned job was created; drafts and pending jobs have no open date, but their cards still need a timeline. */
  const startedAt = new Map<string, string>();

  for (const { job: { openedDaysAgo, dueInDays, updatedDaysAgo, ...j }, sla } of PLANS) {
    const jd = s.jds.find((x) => x.id === j.jdId)!;
    startedAt.set(j.id, daysAgo(openedDaysAgo));
    const job: Job = {
      ...jobPostFromJd(jd),
      ...j,
      employment: 'Full-time',
      stageSla: { ...SLA, ...sla },
      ...(isPublished(j.status) ? { openedAt: daysAgo(openedDaysAgo) } : {}),
      ...(dueInDays !== undefined ? { targetHiringDate: daysAgo(-dueInDays).slice(0, 10) } : {}),
      ...(updatedDaysAgo !== undefined ? { updatedAt: daysAgo(updatedDaysAgo) } : {}),
      ...(j.approval ? { approval: { ...j.approval, requestedAt: daysAgo(openedDaysAgo), ...(j.approval.decidedBy ? { decidedAt: daysAgo(1) } : {}) } } : {}),
    };
    jobs.push(job);
  }

  // New jobs first, then the extras, so the candidates each job gets stay the same as more plans are added.
  const planned = [
    ...PLANS.flatMap((p) => (p.apps ? [[jobs.find((j) => j.id === p.job.id)!, p.apps] as const] : [])),
    ...Object.entries(EXTRA_APPS).map(([id, plan]) => [[...s.jobs, ...jobs].find((j) => j.id === id)!, plan] as const),
  ];
  for (const [job, plan] of planned) {
    const openedDaysAgo = Math.max(0, Math.floor((now - Date.parse(startedAt.get(job.id) ?? jobStartedAt(job))) / 86_400_000));

    // Score every candidate against the JD so the "best"/"worst" picks really are high or low matches.
    const req = requirementsForJob(job, s.jds, s.taxonomy);
    const free = s.candidates
      .filter((c) => !used.has(c.id))
      .map((c) => ({ c, e: evaluateApplication(c, req, daysAgo(1), '') }))
      .sort((a, b) => (plan.pick === 'worst' ? a.e.score - b.e.score : b.e.score - a.e.score));
    // Only people whose role fits the job (a QA job gets testers, a marketing job marketers...), unless too few do.
    const want = plan.stages.length;
    const fitting = free.filter(({ c }) => fitsJob(c.title, job));
    const ranked = fitting.length >= want ? fitting : free;
    // "any": spread evenly over them, so the picks range from strong to weak matches.
    const chosen = plan.pick === 'any' ? plan.stages.map((_, k) => ranked[Math.floor(((k + 0.5) * ranked.length) / want)]) : ranked;

    plan.stages.forEach((stage, i) => {
      const { c } = chosen[i];
      used.add(c.id);
      n += 1;
      const id = `app-demo-${String(n).padStart(2, '0')}`;
      const by = STAFF[n % STAFF.length];
      // Recent applicants first; later stages entered the pipeline earlier. Each reached its stage half a day ago, inside every SLA.
      const added = Math.min(openedDaysAgo, 1 + i * 2);
      const entered = Math.min(added, 0.5);
      const history = stage === 'new'
        ? [{ stage, at: daysAgo(added), by }]
        : [{ stage: 'new' as Stage, at: daysAgo(added), by }, { stage, at: daysAgo(entered), by }];
      // Careers applicants are credited to the job's campaign while it runs (as applyFromCareers does), so campaign KPIs count them.
      const camp = creditedCampaign(job, s.campaigns, daysAgo(added).slice(0, 10));
      apps.push({
        id, candidateId: c.id, jobId: job.id, stage,
        ...(camp ? { source: camp.name, via: 'campaign' as const, campaignId: camp.id } : { source: 'Careers page', via: 'careers' as const }),
        addedBy: by, addedAt: history[0].at, stageEnteredAt: history[history.length - 1].at, history,
        ratings: [], comments: [],
        ...(stage === 'rejected'
          ? plan.withdrew?.includes(i)
            ? { rejectedReason: 'Candidate withdrew', rejectedCode: 'withdrew' as const }
            : { rejectedReason: 'Not a fit for this role', rejectedCode: 'skills' as const }
          : {}),
        aiEvaluations: [evaluateApplication(c, req, daysAgo(entered), `ai-${id}`)],
      });
      activities.push({ type: 'added_to_pipeline', candidateId: c.id, applicationId: id, jobId: job.id, by, at: history[0].at, detail: `Added to ${job.title}${camp ? ` via ${camp.name}` : ''}` });
    });
  }

  return {
    ...s,
    jobs: [...s.jobs, ...jobs].map(withQuestionVi),
    applications: [...s.applications, ...records(apps, [...s.jobs, ...jobs])],
    activities: [...s.activities, ...activities].sort((a, b) => a.at.localeCompare(b.at)),
  };
}
