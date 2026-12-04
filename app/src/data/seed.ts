import { evaluateApplication, requirementsForJob } from '../domain/aiEvaluation';
import type {
  Activity, Application, ApplicationComment, ApplicationRating, Campaign, Candidate, DemoState, Interview, Job, Jd, Note,
  Offer, Prompt, Stage, StageHistoryEntry, TaxonomyItem, User, Via, EmploymentType, WorkMode,
} from '../domain/types';
import { nextCampaignCode } from '../domain/campaigns';
import { isPublished } from '../domain/jobOpenDate';
import { SOURCE_CAREERS, SOURCE_CV_UPLOAD, SOURCE_MANUAL, SOURCE_REFERRAL, SOURCE_TALENT_POOL } from '../domain/sources';
import { HANDOFF_TARGET, TEMPLATE_COPY } from '../domain/hiring';
import { STAGES } from '../domain/stages';
import { normalizeEmail } from '../domain/normalize';
import { withFlowDetail, withProfiles, withSeedInvites } from './seedDetail';
import { buildShowcaseJd, buildShowcaseJob } from './showcaseJob';
import { withDemoJobs } from './demoJobs';
import { INAPPS_DEMO_JOBS, withInappsRounds } from './seedRounds';
import { initialDefaultPipeline, STANDARD_SLA } from '../domain/defaultPipeline';
import { withoutClashes } from './seedSchedule';
import { withMatchShowcase } from './matchShowcase';
import { withJdDetails, withJobPosts } from './jobPosts';
import { departmentFamily, fitsJob, titleFamily } from './titleFit';
import { jobsForCandidate } from '../domain/jobsForYou';
import {
  COMMENTS, DOMAINS, ENGLISH, FIRST_NAMES, GROUPS, LAST_NAMES, MIDDLE_NAMES, NOTE_TEXTS,
  REJECT_REASONS, SENIORITY, SKILLS, TAGS, TITLES,
} from './names';

export type Rng = () => number;

/** Small deterministic PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Default reference "now": a given rng and base always yield identical timestamps. */
export const SEED_BASE_TIME = Date.parse('2026-11-16T09:00:00.000Z');
const HOUR = 3_600_000;

/** Timestamps relative to the seed's reference time. */
interface Clock {
  iso(offsetHours: number): string;
  daysAgo(days: number): string;
}
const clockAt = (base: number): Clock => {
  const iso = (offsetHours: number) => new Date(base + offsetHours * HOUR).toISOString();
  return { iso, daysAgo: (d) => iso(-24 * d) };
};

const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
function sample<T>(rng: Rng, xs: readonly T[], n: number): T[] {
  const pool = [...xs];
  const out: T[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}
const fold = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

// The four JDs, the english-level taxonomy and the four prompts the mockup shows.
const JD_ROWS: Array<Pick<Jd, 'id' | 'code' | 'title' | 'domains' | 'skills' | 'createdAt' | 'updatedAt'>> = [
  {
    id: 'jd-2026-004', code: 'JD-2026-004', title: 'Senior Growth Marketing Lead',
    domains: ['Software Development', 'IT Services', 'Digital Marketing'],
    skills: ['Google Ads', 'GA4', 'Meta Ads', 'SEO', 'Email Marketing', 'HubSpot', 'Looker Studio', 'A/B Testing', 'CRO', 'SQL', 'Funnel Analysis', 'Marketing Automation'],
    createdAt: '2026-07-08', updatedAt: '2026-07-08',
  },
  {
    id: 'jd-2026-003', code: 'JD-2026-003', title: 'Tech Lead / Senior Engineer',
    domains: ['SaaS', 'B2B Sales Technology'],
    skills: ['ReactJS', 'TypeScript', 'Node.js', 'PostgreSQL', 'Docker', 'AWS', 'GraphQL', 'CI/CD', 'System Design', 'Code Review', 'Mentoring', 'Redis'],
    createdAt: '2026-06-11', updatedAt: '2026-06-11',
  },
  {
    id: 'jd-2026-002', code: 'JD-2026-002', title: 'Senior Frontend Developer',
    domains: ['Healthcare', 'SaaS'],
    skills: ['React', 'TypeScript', 'Vue'],
    createdAt: '2026-06-08', updatedAt: '2026-06-08',
  },
  {
    id: 'jd-2026-001', code: 'JD-2026-001', title: 'Senior Flutter & Java Engineer',
    domains: ['Robotics', 'Mobile Applications'],
    skills: ['Flutter', 'Java', 'Dart', 'Kotlin', 'REST APIs'],
    createdAt: '2026-04-10', updatedAt: '2026-04-10',
  },
];

/**
 * Demo clients for the regular seed (InApps builds products and dedicated teams for overseas clients; all names are
 * fictional). The mockup fixture keeps prod's empty client column.
 */
const JD_CLIENTS: Record<string, string> = {
  'jd-2026-004': 'Northwind Retail', 'jd-2026-003': 'Acme SaaS', 'jd-2026-002': 'MediCore Health', 'jd-2026-001': 'Corvo Warehouse Robotics',
};
/** Domain fixes for the regular seed only (JD_ROWS stays as the mockup fixture shows it): the robotics client is a logistics business. */
const JD_DOMAINS: Record<string, string[]> = { 'jd-2026-001': ['Logistics', 'Mobile Applications'] };
const withClients = (jds: Jd[]): Jd[] => jds.map((j) => ({ ...j, client: JD_CLIENTS[j.id] ?? '', domains: JD_DOMAINS[j.id] ?? j.domains }));

export function buildJds(): Jd[] {
  return JD_ROWS.map((r) => ({
    ...r,
    client: '',
    status: 'Published',
    body:
      `${r.title.toUpperCase()}\n\nABOUT THE ROLE\nWe are looking for a ${r.title} to join our team ` +
      `in ${r.domains.join(' and ')}.\n\nTECH STACK\n${r.skills.join(', ')}\n\nMUST-HAVE SKILLS\n` +
      '- 5+ years of relevant professional experience\n- Strong written and spoken communication',
  }));
}

/**
 * Email templates live beside the prompts (id prefix `email-`); the System Config page splits them by that prefix.
 * Each has an English (`subject` / `text`) and a Vietnamese (`subjectVi` / `textVi`) version; the system sends Vietnamese
 * by default. Subjects use placeholders like the body ({{job}}); names and descriptions come from TEMPLATE_COPY.
 */
export function buildEmailTemplates(): Prompt[] {
  type Copy = { subject: string; text: string };
  const row = (id: string, en: Copy, vi: Copy): Prompt => {
    const copy = TEMPLATE_COPY[`email-${id}`].en;
    return {
      id: `email-${id}`, name: copy.name, description: copy.description, subject: en.subject, text: en.text,
      subjectVi: vi.subject, textVi: vi.text, updatedAt: '2026-03-10T09:00:00',
    };
  };
  const sign = '\n\nBest regards,\nThe InApps recruitment team';
  const ky = '\n\nTrân trọng,\nĐội ngũ tuyển dụng InApps';
  return [
    row('application-received',
      { subject: 'Application received – {{job}}', text: `Hi {{name}},\n\nThanks for applying for {{job}}. We received your application and will be in touch soon.${sign}` },
      { subject: 'Xác nhận đã nhận hồ sơ – {{job}}', text: `Chào anh/chị {{name}},\n\nCảm ơn anh/chị đã ứng tuyển vị trí {{job}} tại InApps. Chúng tôi đã nhận được hồ sơ và sẽ liên hệ lại với anh/chị trong thời gian sớm nhất.${ky}` }),
    row('interview-invite',
      { subject: 'Interview invitation – {{job}}', text: `Hi {{name}},\n\nWe would like to invite you to an interview for {{job}}.\n\nTime: {{time}}\nWhere: {{place}}\n\nPlease reply to confirm.${sign}` },
      { subject: 'Thư mời phỏng vấn – {{job}}', text: `Chào anh/chị {{name}},\n\nCảm ơn anh/chị đã quan tâm đến vị trí {{job}}. InApps trân trọng mời anh/chị tham gia buổi phỏng vấn:\n\nThời gian: {{time}}\nĐịa điểm / link họp: {{place}}\n\nAnh/chị vui lòng phản hồi email này để xác nhận tham dự. Nếu khung giờ trên chưa phù hợp, anh/chị cứ báo lại để chúng tôi sắp xếp thời gian khác.${ky}` }),
    row('interview-reschedule',
      { subject: 'Interview rescheduled – {{job}}', text: `Hi {{name}},\n\nYour interview for {{job}} has been moved.\n\nPrevious time: {{oldTime}}\nNew time: {{time}}\nWhere: {{place}}\n\nSorry for the change. Please reply to confirm the new time.${sign}` },
      { subject: 'Thay đổi lịch phỏng vấn – {{job}}', text: `Chào anh/chị {{name}},\n\nBuổi phỏng vấn vị trí {{job}} của anh/chị đã được dời sang thời gian mới:\n\nThời gian cũ: {{oldTime}}\nThời gian mới: {{time}}\nĐịa điểm / link họp: {{place}}\n\nMong anh/chị thông cảm cho sự thay đổi này và phản hồi email để xác nhận lịch mới giúp chúng tôi.${ky}` }),
    row('interview-cancelled',
      { subject: 'Interview cancelled – {{job}}', text: `Hi {{name}},\n\nWe are sorry to let you know that your interview ({{round}}) for {{job}} on {{time}} has been cancelled because the position is no longer open.\n\nThank you for your time and interest. We will keep your profile on file and contact you when a suitable opportunity comes up.${sign}` },
      { subject: 'Huỷ lịch phỏng vấn – {{job}}', text: `Chào anh/chị {{name}},\n\nChúng tôi rất tiếc phải thông báo buổi {{round}} cho vị trí {{job}} vào lúc {{time}} đã được huỷ do vị trí này đã đóng tuyển.\n\nCảm ơn anh/chị đã dành thời gian và quan tâm đến InApps. Chúng tôi sẽ lưu hồ sơ và liên hệ khi có cơ hội phù hợp.${ky}` }),
    row('interview-thanks',
      { subject: 'Thank you for interviewing – {{job}}', text: `Hi {{name}},\n\nThank you for taking the time to meet us for your interview ({{round}}) for {{job}}. We are reviewing the feedback and will let you know the outcome soon.${sign}` },
      { subject: 'Cảm ơn anh/chị đã tham gia phỏng vấn – {{job}}', text: `Chào anh/chị {{name}},\n\nCảm ơn anh/chị đã dành thời gian tham gia buổi {{round}} cho vị trí {{job}}. Hội đồng phỏng vấn đang tổng hợp đánh giá và chúng tôi sẽ thông báo kết quả đến anh/chị trong thời gian sớm nhất.${ky}` }),
    row('round-passed',
      { subject: 'You passed the interview round – {{job}}', text: `Hi {{name}},\n\nGood news: you passed your interview ({{round}}) for {{job}}.\n\nNext step: {{nextStep}}\n\nWe will be in touch with the details soon.${sign}` },
      { subject: 'Chúc mừng anh/chị đã vượt qua vòng phỏng vấn – {{job}}', text: `Chào anh/chị {{name}},\n\nChúc mừng anh/chị đã vượt qua vòng {{round}} cho vị trí {{job}}.\n\nBước tiếp theo: {{nextStep}}\n\nChúng tôi sẽ sớm liên hệ để gửi thông tin chi tiết.${ky}` }),
    row('offer',
      { subject: 'Job offer – {{job}}', text: `Hi {{name}},\n\nWe are happy to offer you the {{job}} position.\n\nSalary: {{salary}} (gross / month)\nStart date: {{startDate}}\n\nThis offer is valid until {{validUntil}}.\n\nAccept or decline online: {{portalLink}} (sign in with this email address), or simply reply to this email.${sign}` },
      { subject: 'Thư mời nhận việc – {{job}}', text: `Chào anh/chị {{name}},\n\nInApps rất vui mừng gửi đến anh/chị lời mời nhận việc cho vị trí {{job}}.\n\nMức lương: {{salary}} (gross / tháng)\nNgày bắt đầu: {{startDate}}\n\nLời mời này có hiệu lực đến hết ngày {{validUntil}}.\n\nAnh/chị có thể chấp nhận hoặc từ chối trực tuyến tại {{portalLink}} (đăng nhập bằng địa chỉ email này), hoặc trả lời trực tiếp email này.${ky}` }),
    row('stage-update',
      { subject: 'Application update – {{job}}', text: `Hi {{name}},\n\nA quick update on your application for {{job}}: you are now at the {{stage}} step. We will be in touch with next steps.${sign}` },
      { subject: 'Cập nhật tình trạng hồ sơ – {{job}}', text: `Chào anh/chị {{name}},\n\nChúng tôi xin cập nhật tình trạng hồ sơ ứng tuyển vị trí {{job}} của anh/chị: hồ sơ hiện đang ở bước {{stage}}. Chúng tôi sẽ liên hệ với anh/chị về các bước tiếp theo.${ky}` }),
    row('rejection',
      { subject: 'Your application – {{job}}', text: `Hi {{name}},\n\nThank you for your interest in {{job}}. We will not move forward this time, but we will keep your profile on file.${sign}` },
      { subject: 'Kết quả ứng tuyển – {{job}}', text: `Chào anh/chị {{name}},\n\nCảm ơn anh/chị đã quan tâm và dành thời gian cho vị trí {{job}} tại InApps. Sau khi cân nhắc kỹ, rất tiếc lần này chúng tôi chưa thể tiếp tục cùng anh/chị. Chúng tôi sẽ lưu hồ sơ của anh/chị và liên hệ khi có cơ hội phù hợp hơn.\n\nChúc anh/chị nhiều thành công.${ky}` }),
  ];
}

/** Company defaults for job-post sections (id prefix `content-`), edited on System Config > Job content. */
export function buildContentTemplates(): Prompt[] {
  const row = (id: string, name: string, description: string, text: string): Prompt =>
    ({ id: `content-${id}`, name, description, text, updatedAt: '2026-03-10T09:00:00' });
  return [
    row('why-love', "Why you'll love working here", 'Prefilled into every new job; editable per job',
      [
        '- Competitive salary with a 13th-month bonus and yearly performance review',
        '- Work with international clients on modern stacks',
        '- Hybrid working and flexible hours',
        '- Premium health insurance and a yearly health check',
        '- Learning budget for courses and certifications',
        '- Team trips, sports clubs and monthly team events',
      ].join('\n')),
    row('additional-info', 'Additional information', 'Added under the job facts when AI drafts the section',
      ['- Working hours: Monday to Friday, 8:30 to 17:30', '- Interview process: HR screening, technical interview, final interview'].join('\n')),
  ];
}

export function buildPrompts(): Prompt[] {
  const row = (id: string, name: string, description: string, updatedAt: string, text: string): Prompt =>
    ({ id, name, description, text, updatedAt });
  return [
    row('prompt-candidate-evaluation', 'Candidate Evaluation', 'Used for evaluating candidates in AI Chat', '2026-03-24T15:30:21',
      'You are a recruiting assistant. Evaluate the candidate against the question and answer concisely with evidence from the CV.'),
    row('prompt-jd-matching', 'Jd Matching', 'Used for AI ranking of candidates against a job description', '2026-03-24T15:25:53',
      'Rank candidates by how well their skills, seniority and domains match the job description. Return a score from 0 to 100 and a one-line reason.'),
    row('prompt-jd-generation', 'Jd Generation', 'Used for generating Job Descriptions from text or file input', '2026-03-13T16:51:04',
      'Turn the provided notes into a structured job description with role summary, tech stack and must-have skills.'),
    row('prompt-cv-extraction-batch', 'Cv Extraction Batch', 'Used for extracting structured data from multiple CVs in batch', '2026-03-24T10:33:40',
      'Extract name, contact details, title, seniority, skills, domains and English level from each CV as JSON.'),
  ];
}

const taxItem = (kind: TaxonomyItem['kind'], label: string, usage: number): TaxonomyItem => ({
  id: `tax-${kind}-${fold(label).replace(/[^a-z0-9]+/g, '-')}`,
  kind, label, active: true, usage, updatedAt: '2026-02-24',
});

/** English levels as the mockup's taxonomy page lists them; usage is 0 there. */
export function buildEnglishTaxonomy(): TaxonomyItem[] {
  return ['Advanced', 'Intermediate', 'Basic', 'Fluent'].map((l) => taxItem('english', l, 0));
}

function buildTaxonomy(candidates: Candidate[]): TaxonomyItem[] {
  return [
    ...buildEnglishTaxonomy().map((t) => ({ ...t, usage: candidates.filter((c) => c.english === t.label).length })),
    ...DOMAINS.map((d) => taxItem('domain', d, candidates.filter((c) => c.domains.includes(d)).length)),
    ...SENIORITY.map((s) => taxItem('seniority', s, candidates.filter((c) => c.seniority === s).length)),
  ];
}

/**
 * The InApps hiring team: Hòa leads recruitment (approvals, offers, the candidate portal contact), Tiên is the main
 * recruiter, and Huy / Linh / Chau / Tam are the rest of the recruiting desk. Thu (Delivery Manager) and Nam
 * (Engineering Manager) are the hiring managers; Quang is a senior engineer who interviews.
 */
const USER_ROWS: Array<[id: string, name: string, email: string, role: string]> = [
  ['u-admin', 'Super Admin', 'admin@company.demo', 'Super Admin'],
  ['u-hoa', 'Hòa Đặng', 'hoa.dang@company.demo', 'Recruitment Lead'],
  ['u-tien', 'Tiên Nguyễn', 'tien.nguyen@company.demo', 'Recruiter'],
  ['u-huy', 'Pham Gia Huy', 'huy.pham@company.demo', 'Recruiter'],
  ['u-linh', 'Do Khanh Linh', 'linh.do@company.demo', 'Recruiter'],
  ['u-chau', 'Dang Minh Chau', 'chau.dang@company.demo', 'Recruiter'],
  ['u-tam', 'Bui Thanh Tam', 'tam.bui@company.demo', 'Recruiter'],
  ['u-thu', 'Mai Anh Thu', 'thu.mai@company.demo', 'Hiring Manager'],
  ['u-nam', 'Vu Hoang Nam', 'nam.vu@company.demo', 'Hiring Manager'],
  ['u-quang', 'Ly Quoc Quang', 'quang.ly@company.demo', 'Interviewer'],
];
/**
 * Who uploads CVs and adds candidates to pipelines: the recruiting desk, Tiên most often (one rng draw per pick
 * whatever the list, so the rest of the seed draws the same numbers).
 */
const RECRUITING = ['u-tien', 'u-hoa', 'u-tien', 'u-huy', 'u-tien', 'u-linh', 'u-chau', 'u-tam'];
/** Who comments on and rates applications: recruiters plus the hiring managers and the interviewer. */
const REVIEWERS = ['u-tien', 'u-nam', 'u-hoa', 'u-quang', 'u-thu', 'u-huy', 'u-linh'];
/** The recruiters the Dashboard compares: the HR lead, the main recruiter and three more for contrast. */
export const DASHBOARD_RECRUITERS = ['u-hoa', 'u-tien', 'u-huy', 'u-linh', 'u-chau'];

function buildUsers(clock: Clock): User[] {
  return USER_ROWS.map(([id, name, email, role], i) => ({
    id, name, email, role, status: 'Active', createdAt: clock.daysAgo(300 - i * 20).slice(0, 10),
  }));
}

type JobRow = [id: string, jdId: string, title: string, status: Job['status'], department: string, level: string, location: string, hiringManager: string];
/** InApps offices are in Ho Chi Minh City and Da Nang; some client teams work remotely. */
const JOB_ROWS: JobRow[] = [
  ['job-1', 'jd-2026-002', 'Senior Frontend Developer', 'open', 'Engineering', 'Senior', 'Ho Chi Minh City', 'u-thu'],
  ['job-2', 'jd-2026-003', 'Tech Lead / Senior Engineer', 'open', 'Engineering', 'Lead', 'Remote', 'u-nam'],
  ['job-3', 'jd-2026-001', 'Senior Flutter & Java Engineer', 'open', 'Engineering', 'Senior', 'Da Nang', 'u-thu'],
  // Marketing roles belong to InApps' digital-marketing team; the HR lead stands in as their hiring manager.
  ['job-4', 'jd-2026-004', 'Senior Growth Marketing Lead', 'open', 'Marketing', 'Senior', 'Ho Chi Minh City', 'u-hoa'],
  ['job-5', 'jd-2026-001', 'Mobile Engineer (Flutter)', 'pending_approval', 'Engineering', 'Middle', 'Da Nang', 'u-nam'],
  ['job-6', 'jd-2026-004', 'Growth Marketing Manager', 'closed', 'Marketing', 'Middle', 'Ho Chi Minh City', 'u-hoa'],
];

function buildJobs(clock: Clock): Job[] {
  return JOB_ROWS.map(([id, jdId, title, status, department, level, location, hiringManager], i) => ({
    id, jdId, title, department, level, status, location,
    employment: 'Full-time',
    // Every seeded job runs the workspace default as is: the InApps process (no pipeline stored) with standard SLAs.
    stageSla: { ...STANDARD_SLA },
    // Only published jobs carry an open date; job-5 still waits for approval.
    ...(isPublished(status) ? { openedAt: clock.daysAgo(90 - i * 10) } : {}),
    hiringManager,
    ...JOB_EXTRAS[i],
    ...urgency(i, clock),
    ...(JOB_CAMPAIGN[id] ? { campaignId: JOB_CAMPAIGN[id] } : {}),
    ...(JOB_EXTRAS[i].approval ? { approval: { ...JOB_EXTRAS[i].approval!, requestedAt: clock.daysAgo(1) } } : {}),
  }));
}

/** The campaign each job currently runs in (picked on the job form). camp-3 has finished, so its jobs moved on. */
const JOB_CAMPAIGN: Record<string, string> = { 'job-1': 'camp-1', 'job-2': 'camp-1', 'job-3': 'camp-2', 'job-4': 'camp-7', 'job-5': 'camp-4' };

/** Hiring urgency per JOB_ROWS index: two urgent jobs, one of them already overdue (no rng draws). */
function urgency(i: number, clock: Clock): Partial<Job> {
  const due = (days: number) => clock.daysAgo(-days).slice(0, 10);
  return [
    { hiringPriority: 'critical', targetHiringDate: due(25), urgencyReason: 'Client project starts next month and needs two more frontend devs.' },
    { hiringPriority: 'high', targetHiringDate: due(45) },
    { hiringPriority: 'urgent', targetHiringDate: due(-5), urgencyReason: 'Corvo adds a second warehouse site in January; the mobile squad needs three more engineers. Approved by the Delivery Director.' },
    { hiringPriority: 'normal', targetHiringDate: due(60) },
    { hiringPriority: 'normal', targetHiringDate: due(90) },
    { hiringPriority: 'normal', targetHiringDate: due(-20) },
  ][i] as Partial<Job>;
}

const MIL = 1_000_000;
/** Salary, collaborators and application questions per JOB_ROWS index (no rng draws, so the rest of the seed is unchanged). */
const JOB_EXTRAS: Array<Partial<Job>> = [
  { workplace: 'hybrid', headcount: 2, salaryMin: 40 * MIL, salaryMax: 60 * MIL, currency: 'VND', showSalary: true, collaborators: ['u-tien', 'u-huy'],
    questions: [
      { id: 'q-notice', label: 'What is your notice period?', type: 'text', required: false },
      { id: 'q-onsite', label: 'Can you work onsite 3 days a week?', type: 'yesno', required: false },
    ] },
  { workplace: 'remote', headcount: 1, salaryMin: 75 * MIL, salaryMax: 110 * MIL, currency: 'VND', showSalary: false, collaborators: ['u-tien', 'u-linh'],
    questions: [
      { id: 'q-lead', label: 'How many engineers have you led?', type: 'text', required: true },
      { id: 'q-english', label: 'Are you comfortable working in English daily?', type: 'yesno', required: true },
    ] },
  { workplace: 'hybrid', headcount: 3, salaryMin: 35 * MIL, salaryMax: 50 * MIL, currency: 'VND', showSalary: true, collaborators: ['u-tien', 'u-linh'], questions: [] },
  { workplace: 'hybrid', headcount: 1, salaryMin: 30 * MIL, salaryMax: 45 * MIL, currency: 'VND', showSalary: true, collaborators: ['u-chau', 'u-tien'], questions: [] },
  { workplace: 'hybrid', headcount: 2, collaborators: ['u-tien', 'u-huy'], education: 'college', approval: { requestedBy: 'u-tien', requestedAt: '' } },
  { workplace: 'onsite', headcount: 1, collaborators: ['u-chau', 'u-tam'] },
];

/**
 * Two candidates with a login (one in Interview, one at Offer), each with CV versions; the first also has
 * pending proposals so the HR review flow can be demoed straight away. Deterministic, no rng.
 */
function withCandidateAccounts(candidates: Candidate[], apps: Application[], clock: Clock, suggests?: (c: Candidate) => boolean): { candidates: Candidate[]; users: User[] } {
  const withEmail = (a: Application) => !!candidates.find((c) => c.id === a.candidateId)?.email;
  // Prefer someone the portal's "Jobs for you" has an open job to suggest to, so that block has something to show.
  const suggested = (a: Application) => !!suggests?.(candidates.find((c) => c.id === a.candidateId)!);
  const pickFor = (...stages: Stage[]) => (apps.find((a) => stages.includes(a.stage) && withEmail(a) && suggested(a)) ?? apps.find((a) => stages.includes(a.stage) && withEmail(a)))?.candidateId;
  // The Offer login needs a sent offer so accept / decline can be demoed (fall back to any Offer card).
  // and only one offer, so the portal shows a single Accept / Decline.
  const offersOf = (cid: string) => apps.filter((a) => a.candidateId === cid && a.offer).length;
  const sentOffer = apps.find((a) => a.stage === 'offer' && a.offer?.status === 'sent' && withEmail(a) && offersOf(a.candidateId) === 1)?.candidateId;
  // The in-process login sits in one of the rounds (Technical Interview, else Assessment).
  const ids = [pickFor('interview', 'assessment'), sentOffer ?? pickFor('offer')].filter((x, i, xs): x is string => !!x && xs.indexOf(x) === i);
  const users: User[] = ids.map((cid, i) => {
    const c = candidates.find((x) => x.id === cid)!;
    return { id: `u-cand-${i + 1}`, name: c.name, email: c.email, role: 'Candidate', status: 'Active', createdAt: clock.daysAgo(30).slice(0, 10), candidateId: cid };
  });
  const updated = candidates.map((c) => {
    const i = ids.indexOf(c.id);
    if (i < 0) return c;
    const by = `u-cand-${i + 1}`;
    const file = (v: number) => `${fold(c.name).replace(/\s+/g, '-')}-cv-v${v}.pdf`;
    return {
      ...c,
      cvVersions: [
        { id: `cv-${c.id}-1`, fileName: file(1), at: clock.daysAgo(30), by },
        { id: `cv-${c.id}-2`, fileName: file(2), at: clock.daysAgo(2), by },
      ],
      ...(i === 0
        ? { suggestions: [
            { id: `sg-${c.id}-1`, field: 'seniority' as const, value: c.seniority === 'Senior' ? 'Lead' : 'Senior', at: clock.daysAgo(1) },
            { id: `sg-${c.id}-2`, field: 'skills' as const, value: [...c.skills, 'Docker'], at: clock.daysAgo(1) },
          ] }
        : {}),
    };
  });
  return { candidates: updated, users };
}

/** Interviews, offers and hand-offs that match each seeded application's stage (deterministic, no rng). */
/** Seeded applications were scored when they entered the pipeline: one evaluation each, nothing pending. */
function withAiEvaluations(apps: Application[], candidates: Candidate[], jobs: Job[], jds: Jd[], taxonomy: TaxonomyItem[]): Application[] {
  return apps.map((a) => {
    const c = candidates.find((x) => x.id === a.candidateId);
    const job = jobs.find((j) => j.id === a.jobId);
    if (!c || !job) return a;
    return { ...a, aiEvaluations: [evaluateApplication(c, requirementsForJob(job, jds, taxonomy), a.addedAt, `ai-${a.id}-1`)] };
  });
}

/** The hiring manager of each core job; interviews alternate between that manager and the interviewer. */
const HM_OF: Record<string, string> = Object.fromEntries(JOB_ROWS.map((r) => [r[0], r[7]]));

function withHiringRecords(apps: Application[], clock: Clock, managers: Record<string, string> = HM_OF): Application[] {
  const at = (hoursFromNow: number) => {
    const d = new Date(Date.parse(clock.iso(hoursFromNow)));
    d.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  };
  return apps.map((a, i) => {
    const interviewer = i % 2 ? 'u-quang' : managers[a.jobId] ?? 'u-nam';
    // Past rounds of an offer / hire: the Technical Interview, then the Manager Interview with the job's hiring manager.
    const manager = managers[a.jobId] ?? 'u-nam';
    const past = (n: number): Interview => ({
      id: `int-${a.id}-${n}`, round: n === 1 ? 'Technical Interview' : 'Manager Interview', stage: n === 1 ? 'interview' : 'final_interview',
      at: at(-24 * (6 - n)),
      durationMin: 60, mode: n === 1 ? 'online' : 'onsite', place: n === 1 ? 'https://meet.example.com/intalent' : 'Meeting room 3',
      interviewers: [n === 1 ? interviewer : manager], status: 'done', createdBy: a.addedBy,
      scorecards: [{
        by: n === 1 ? interviewer : manager, at: clock.iso(-24 * (6 - n) + 2),
        scores: { technical: 4, communication: 3 + (i % 3), problem: 4, culture: 4 }, recommendation: i % 3 ? 'yes' : 'strong_yes',
        note: 'Solid fundamentals, clear communication.',
      }],
      result: { outcome: 'pass', by: a.addedBy, at: clock.iso(-24 * (6 - n) + 3) },
    });
    const offer = (status: Offer['status']): Offer => ({
      salary: 45 * MIL, currency: 'VND', startDate: clock.daysAgo(-21).slice(0, 10), contract: 'Full-time',
      validUntil: clock.daysAgo(-5).slice(0, 10), status, createdBy: 'u-hoa', updatedAt: clock.daysAgo(2),
      sentAt: clock.daysAgo(2), ...(status === 'accepted' ? { respondedAt: clock.daysAgo(1) } : {}),
    });
    if (a.stage === 'interview') {
      return { ...a, interviews: [{
        id: `int-${a.id}-1`, round: 'Technical Interview', stage: 'interview', at: at(24 * (1 + (i % 4)) + 2), durationMin: 60,
        mode: i % 2 ? 'online' : 'onsite', place: i % 2 ? 'https://meet.example.com/intalent' : 'Meeting room 2',
        interviewers: [interviewer], status: 'scheduled', scorecards: [], createdBy: a.addedBy,
      }] };
    }
    if (a.stage === 'offer') return { ...a, interviews: [past(1), past(2)], offer: offer(i % 2 ? 'sent' : 'draft') };
    if (a.stage === 'hired') {
      return { ...a, interviews: [past(1), past(2)], offer: offer('accepted'),
        ...(i % 2 ? { handoff: { at: clock.daysAgo(1), by: 'u-hoa', target: HANDOFF_TARGET } } : {}) };
    }
    return a;
  });
}

/**
 * Jobs that brought applicants to each campaign with seeded traffic (active or completed; draft, scheduled,
 * paused-from-the-start and cancelled ones had none). Fixed, so the seeded applications draw the same numbers.
 */
const SEEDED_TRAFFIC: Record<string, string[]> = { 'camp-1': ['job-1', 'job-2'], 'camp-2': ['job-3'], 'camp-3': ['job-4', 'job-6'] };

function buildCampaigns(clock: Clock): Campaign[] {
  const day = (d: number) => clock.daysAgo(d).slice(0, 10);
  const made: Campaign[] = [];
  const make = (c: Omit<Campaign, 'code' | 'createdAt'>, createdDaysAgo: number) => {
    const createdAt = clock.daysAgo(createdDaysAgo);
    made.push({ ...c, code: nextCampaignCode(made, createdAt), createdAt });
  };
  make({
    id: 'camp-1', name: 'Frontend Q4 Ramp-up', owner: 'u-tien',
    priority: 'high', description: 'Staff the MediCore Health web squad before the project kicks off in January.',
    goals: { targetApplicants: 40, budget: 60_000_000, currency: 'VND' },
    start: day(40), end: day(-20), applicationDeadline: day(-10), status: 'active', stats: { views: 1240 },
  }, 42);
  make({
    id: 'camp-2', name: 'Corvo Mobile Squad', owner: 'u-tien', priority: 'urgent',
    description: 'Flutter engineers for the Corvo Warehouse Robotics team in Da Nang.',
    goals: { targetApplicants: 25 },
    // Still active after its end date: the detail page offers to mark it completed.
    start: day(25), end: day(3), status: 'active', stats: { views: 860 },
  }, 27);
  make({
    id: 'camp-3', name: 'Growth Marketing Referral', owner: 'u-hoa',
    goals: { targetApplicants: 15, budget: 38_000_000, currency: 'VND' },
    start: day(70), end: day(10), status: 'completed', stats: { views: 410 },
  }, 72);
  make({
    id: 'camp-4', name: 'Fresher Program 2027', owner: 'u-hoa', priority: 'medium',
    description: 'Yearly intake of fresh graduates and interns for the Ho Chi Minh City and Da Nang offices.',
    goals: { targetApplicants: 60 },
    start: day(-15), end: day(-75), applicationDeadline: day(-60), status: 'scheduled', stats: { views: 0 },
  }, 3);
  make({
    id: 'camp-5', name: 'Year-end Referral Drive', owner: 'u-linh',
    goals: {},
    start: day(-30), end: day(-90), status: 'draft', stats: { views: 0 },
  }, 1);
  make({
    id: 'camp-6', name: 'QA Ramp-up – Acme SaaS', owner: 'u-chau', priority: 'low',
    description: 'Cancelled: the client postponed the new QA team to next year.',
    goals: { budget: 20_000_000, currency: 'VND' },
    start: day(20), end: day(-40), status: 'cancelled', stats: { views: 120 },
  }, 22);
  make({
    id: 'camp-7', name: 'Digital Marketing Leads Q4', owner: 'u-huy',
    goals: {},
    start: day(14), end: day(-30), status: 'paused', stats: { views: 95 },
  }, 15);
  return made;
}

/** Unique-contact generator shared by candidates and notes. */
function contactFactory(rng: Rng) {
  const emails = new Set<string>(USER_ROWS.map((u) => normalizeEmail(u[2])));
  const phones = new Set<string>();
  return {
    email(first: string, last: string): string {
      const base = `${fold(first)}.${fold(last)}`;
      let email = `${base}@example.com`;
      for (let n = 2; emails.has(email); n++) email = `${base}${n}@example.com`;
      emails.add(email);
      return email;
    },
    phone(): string {
      for (;;) {
        const d = `09${int(rng, 10_000_000, 99_999_999)}`;
        if (phones.has(d)) continue;
        phones.add(d);
        return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
      }
    },
  };
}
type Contacts = ReturnType<typeof contactFactory>;

const SENIORITY_WEIGHTED = [
  'Intern', 'Junior', 'Junior', 'Middle', 'Middle', 'Middle', 'Senior', 'Senior', 'Senior', 'Senior',
  'Lead', 'Lead', 'Principal', 'Architect',
];

/**
 * Re-titled candidates (by index), no rng: the drawn mix had more DevOps engineers and tech leads than an outsourcing
 * pool really holds, and too few backend / frontend / mobile developers for the jobs' applicants. Their skills follow the
 * new title (withProfiles picks the role's stack).
 */
const RETITLE: Record<number, string> = {
  16: 'Backend Developer', 78: 'Backend Developer', 125: 'Backend Developer', 34: 'Backend Developer',
  86: 'Backend Developer', 120: 'Backend Developer', 117: 'Backend Developer',
  57: 'Frontend Developer', 139: 'Frontend Developer',
  97: 'Full-stack Developer', 107: 'Full-stack Developer',
  54: 'Mobile Developer',
};

function buildCandidates(rng: Rng, count: number, contacts: Contacts, clock: Clock): Candidate[] {
  const names = new Set<string>();
  return Array.from({ length: count }, (_, i) => {
    let last: string, mid: string, first: string, full: string;
    do {
      last = pick(rng, LAST_NAMES);
      mid = pick(rng, MIDDLE_NAMES);
      first = pick(rng, FIRST_NAMES);
      full = `${last} ${mid} ${first}`;
    } while (names.has(full));
    names.add(full);
    // One draw per candidate as always; a few are re-titled so the developer roles the jobs hire for have enough people.
    const drawnTitle = pick(rng, TITLES);
    const title = RETITLE[i] ?? drawnTitle;
    const seniority = pick(rng, SENIORITY_WEIGHTED);
    const skills = sample(rng, SKILLS, int(rng, 3, 8));
    return {
      id: `cand-${String(i + 1).padStart(3, '0')}`,
      name: full,
      title,
      // Every 25th candidate has no email, as parsed CVs sometimes do.
      email: i % 25 === 24 ? '' : contacts.email(first, last),
      phone: contacts.phone(),
      seniority,
      english: pick(rng, ENGLISH),
      skills,
      domains: sample(rng, DOMAINS, int(rng, 1, 3)),
      tags: rng() < 0.3 ? sample(rng, TAGS, 1) : [],
      groups: rng() < 0.25 ? sample(rng, GROUPS, 1) : [],
      cvOwner: pick(rng, RECRUITING),
      source: pick(rng, [SOURCE_CV_UPLOAD, SOURCE_CAREERS, SOURCE_REFERRAL, SOURCE_MANUAL]),
      inTalentPool: true as const,
      createdAt: clock.daysAgo(int(rng, 1, 200)),
      cv: `${title} (${seniority}). Skills: ${skills.join(', ')}.`,
    };
  });
}

const slug = (name: string) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const WORK_MODE_SETS: WorkMode[][] = [['hybrid', 'onsite'], ['remote'], ['remote', 'hybrid'], ['onsite']];
const EMPLOYMENT_SETS: EmploymentType[][] = [['fulltime'], ['fulltime', 'contract'], ['contract', 'freelance'], ['fulltime']];

/**
 * Give the pool overview's CV-quality block something to show, by index (no rng draws, so the rest of
 * the demo stays the same): most candidates consented, a few lack a phone or English level, some CVs
 * are over a year old, and some AI parses have low-confidence fields awaiting HR review.
 */
/**
 * Candidates added in the last few days (index → hours before the seed clock), so the pool's "Added: this week / this
 * month" filters and the newest-first sort show fresh profiles on whatever day the demo runs. All are DevOps, data or
 * design profiles, roles no seeded job takes applicants for, so no application predates its candidate.
 */
const RECENT_HOURS: Record<number, number> = { 0: 1, 6: 5, 32: 26, 67: 50, 103: 75, 21: 120 };

function withQualityVariety(candidates: Candidate[], clock: Clock): Candidate[] {
  return candidates.map((c, i) => {
    const createdAt = RECENT_HOURS[i] !== undefined ? clock.iso(-RECENT_HOURS[i]) : i % 20 === 9 ? clock.daysAgo(380 + i) : c.createdAt;
    return {
      ...c,
      createdAt,
      phone: i % 30 === 14 ? '' : c.phone,
      english: i % 60 === 33 ? '' : c.english,
      consents: c.consents ?? (i % 5 === 3 ? undefined : [{ purpose: 'recruitment' as const, policyVersion: '2026-01', at: createdAt }]),
      parse: c.parse ?? (i % 15 === 7 ? { model: 'cv-extract', at: createdAt, confidence: { seniority: 0.45, english: 0.8, skills: 0.9 }, missing: [] } : undefined),
      // Profile links, work preferences and one do-not-hire flag, so those profile sections have demo content.
      github: c.github ?? (i % 3 === 0 ? `github.com/${slug(c.name)}` : undefined),
      portfolio: c.portfolio ?? (i % 10 === 4 ? `${slug(c.name)}.dev` : undefined),
      workModes: c.workModes ?? WORK_MODE_SETS[i % WORK_MODE_SETS.length],
      employmentTypes: c.employmentTypes ?? EMPLOYMENT_SETS[i % EMPLOYMENT_SETS.length],
      willingToRelocate: c.willingToRelocate ?? i % 4 === 1,
      doNotHire: c.doNotHire ?? (i === 12 ? { reason: 'Accepted the offer, then did not show up on day one.', by: 'u-admin', at: clock.daysAgo(40) } : undefined),
    };
  });
}

/** The original six-stage order; seed paths keep it so the rng draws (and so the demo data) stay the same. */
const LEGACY_PATH: Stage[] = ['new', 'screening', 'interview', 'offer', 'hired', 'rejected'];

/**
 * The legacy paths only reach Technical Interview ('interview'): a few of those cards move on to Manager Interview, and a
 * few are put back in Assessment (they never got past the test), so every column of the InApps process has demo cards.
 */
const EXTRA_STAGES: [from: Stage, to: Stage, count: number][] = [
  ['interview', 'final_interview', 4],
  ['interview', 'assessment', 3],
];

/** Demo applications across the open jobs (cut 30% from 70 so the All jobs board stays readable). */
const APP_COUNT = 49;

const STAGE_COUNTS: Record<Stage, number> = {
  new: 13, screening: 11, interview: 10, assessment: 0, final_interview: 0, custom_1: 0, custom_2: 0, custom_3: 0, custom_4: 0, custom_5: 0, custom_6: 0, offer: 5, hired: 4, rejected: 6, withdrawn: 0,
};

/**
 * The candidate from index `from` on (wrapping) whose title fits the job and who has not applied to it yet, preferring
 * people with no application so far so the applicants spread over the pool. No rng.
 */
function fittingCandidate(candidates: Candidate[], from: number, job: Job, pairs: Set<string>, applied: Set<string>): Candidate {
  const order = candidates.map((_, k) => candidates[(from + k) % candidates.length]);
  const free = order.filter((c) => !pairs.has(`${c.id}|${job.id}`));
  const open = free.filter((c) => fitsJob(c.title, job));
  // Another rng can draw too few people for a role; it then falls back to the job's field, then to the drawn candidate.
  const field = free.filter((c) => titleFamily(c.title) === departmentFamily(job.department));
  return open.find((c) => !applied.has(c.id)) ?? open[0] ?? field[0] ?? free[0];
}

function buildApplications(rng: Rng, candidates: Candidate[], jobs: Job[], campaigns: Campaign[], clock: Clock) {
  const openJobs = jobs.filter((j) => j.status === 'open');
  const closedJob = jobs.find((j) => j.status === 'closed')!;
  const stages = sample(rng, STAGES.flatMap((s) => Array<Stage>(STAGE_COUNTS[s]).fill(s)), APP_COUNT);
  const apps: Application[] = [];
  const activities: Activity[] = [];
  const pairs = new Set<string>();
  const drawnPairs = new Set<string>();
  const applied = new Set<string>();

  stages.forEach((stage, i) => {
    // Finished outcomes sometimes belong to the closed job.
    const jobPool = (stage === 'hired' || stage === 'rejected') && rng() < 0.5 ? [closedJob] : openJobs;
    let drawn: Candidate, job: Job;
    do {
      drawn = pick(rng, candidates);
      job = pick(rng, jobPool);
    } while (drawnPairs.has(`${drawn.id}|${job.id}`));
    drawnPairs.add(`${drawn.id}|${job.id}`);
    // Same draws as before; the applicant is then the first candidate from the drawn one on whose role fits the job.
    const cand = fittingCandidate(candidates, candidates.indexOf(drawn), job, pairs, applied);
    pairs.add(`${cand.id}|${job.id}`);
    applied.add(cand.id);

    const camps = campaigns.filter((c) => SEEDED_TRAFFIC[c.id]?.includes(job.id));
    const r = rng();
    const via: Via = r < 0.3 ? 'careers' : r < 0.7 ? 'talent_pool' : r < 0.9 && camps.length ? 'campaign' : 'manual';
    const campaign = via === 'campaign' ? pick(rng, camps) : undefined;
    const source =
      via === 'careers' ? SOURCE_CAREERS
      : via === 'talent_pool' ? SOURCE_TALENT_POOL
      // A campaign applicant's source is the campaign name. rng() stands in for the former channel pick so later seed draws stay the same.
      : campaign && rng() >= 0 ? campaign.name
      : SOURCE_MANUAL;
    const addedBy = pick(rng, RECRUITING);

    const path: Stage[] = stage === 'rejected'
      ? [...LEGACY_PATH.slice(0, int(rng, 1, 3)), 'rejected']
      : LEGACY_PATH.slice(0, LEGACY_PATH.indexOf(stage) + 1);
    // Same rng draws, in the same order, as before: one for the time in the current stage, then one gap per step.
    const dwellDraw = int(rng, 2, 60);
    const gaps = path.slice(1).map(() => int(rng, 12, 72));
    const sla = job.stageSla[stage];
    // Active stages spread over 0..1.25x (SLA + 1) days, so roughly a fifth of them are overdue.
    const dwellHours = sla === undefined ? 24 * dwellDraw : Math.round(((dwellDraw - 2) / 58) * (sla + 1) * 1.25 * 24);
    let at = -dwellHours - gaps.reduce((n, g) => n + g, 0);
    const history: StageHistoryEntry[] = path.map((s, idx) => {
      if (idx) at += gaps[idx - 1];
      return { stage: s, at: clock.iso(at), by: addedBy };
    });
    const addedAt = history[0].at;
    const last = history[history.length - 1];
    const id = `app-${String(i + 1).padStart(3, '0')}`;
    const comments: ApplicationComment[] =
      stage === 'new' ? [] : [{ by: pick(rng, REVIEWERS), at: last.at, text: pick(rng, COMMENTS) }];
    // Same rng draw as before; the commenting teammate is also the rater.
    const ratings: ApplicationRating[] =
      stage === 'new' ? [] : [{ by: comments[0].by, stars: int(rng, 2, 5), at: last.at }];

    apps.push({
      id, candidateId: cand.id, jobId: job.id, stage, source, via,
      ...(campaign ? { campaignId: campaign.id } : {}),
      addedBy, addedAt, stageEnteredAt: last.at, history,
      ratings,
      comments,
      ...(stage === 'rejected' ? (({ code, note }) => ({ rejectedReason: note, rejectedCode: code }))(pick(rng, REJECT_REASONS)) : {}),
    });
    activities.push({
      type: 'added_to_pipeline', candidateId: cand.id, applicationId: id, jobId: job.id,
      by: addedBy, at: addedAt, detail: `Added to ${job.title} via ${source}`,
    });
    for (const h of history.slice(1)) {
      activities.push({
        type: 'stage_changed', candidateId: cand.id, applicationId: id, jobId: job.id,
        by: h.by, at: h.at, detail: `Moved to ${h.stage}`,
      });
    }
  });

  for (const [from, to, count] of EXTRA_STAGES) {
    for (const app of apps.filter((a) => a.stage === from).slice(-count)) {
      if (to === 'assessment') {
        // Assessment comes before Technical Interview: the card entered Assessment instead (same time, same mover).
        const last = app.history[app.history.length - 1];
        const moved = activities.find((x) => x.applicationId === app.id && x.type === 'stage_changed' && x.at === last.at && x.detail === `Moved to ${from}`);
        if (moved) moved.detail = `Moved to ${to}`;
        last.stage = to;
        app.stage = to;
        continue;
      }
      // A withdrawal replaces the rejection rather than following it.
      if (from === 'rejected') app.history.pop();
      const last = app.history[app.history.length - 1];
      const at = new Date(Date.parse(last.at) + 3_600_000).toISOString();
      app.stage = to;
      app.stageEnteredAt = at;
      app.history.push({ stage: to, at, by: last.by });
      if (to === 'withdrawn') delete app.rejectedReason;
      activities.push({
        type: 'stage_changed', candidateId: app.candidateId, applicationId: app.id, jobId: app.jobId,
        by: last.by, at, detail: `Moved to ${to}`,
      });
    }
  }

  // The legacy paths skip rounds the InApps process runs: a card that reached Technical Interview passed Assessment
  // first, and one that reached Offer passed the Manager Interview. Those steps go into its history halfway between
  // the moves around them (no rng), so the funnel and the pass rates count them.
  const STEP_BEFORE: Partial<Record<Stage, Stage>> = { interview: 'assessment', offer: 'final_interview' };
  for (const app of apps) {
    const history: StageHistoryEntry[] = [];
    app.history.forEach((h, idx) => {
      const missing = STEP_BEFORE[h.stage];
      if (idx > 0 && missing && !app.history.some((x) => x.stage === missing)) {
        const prev = app.history[idx - 1];
        const at = new Date(Math.round((Date.parse(prev.at) + Date.parse(h.at)) / 2)).toISOString();
        history.push({ stage: missing, at, by: h.by });
        activities.push({ type: 'stage_changed', candidateId: app.candidateId, applicationId: app.id, jobId: app.jobId, by: h.by, at, detail: `Moved to ${missing}` });
      }
      history.push(h);
    });
    app.history = history;
  }
  return { apps, activities };
}

function buildNotes(rng: Rng, contacts: Contacts, clock: Clock): Note[] {
  return Array.from({ length: 10 }, (_, i) => {
    const first = pick(rng, FIRST_NAMES);
    const last = pick(rng, LAST_NAMES);
    return {
      id: `note-${String(i + 1).padStart(2, '0')}`,
      name: `${last} ${pick(rng, MIDDLE_NAMES)} ${first}`,
      contact: i % 2 ? contacts.email(`${first}.note`, last) : contacts.phone(),
      text: pick(rng, NOTE_TEXTS),
      createdBy: pick(rng, RECRUITING),
      createdAt: clock.daysAgo(int(rng, 1, 30)),
    };
  });
}

/**
 * Deterministic demo data for a given rng and reference time. The store passes the load time as `base`
 * so days-in-stage, days-open and recent activity look the same on whatever day the demo runs.
 */
export function buildSeed(rng: Rng = mulberry32(20261116), base: number = SEED_BASE_TIME): DemoState {
  const clock = clockAt(base);
  const contacts = contactFactory(rng);
  // Full CV profiles go on before the AI evaluations run, so the stored scores match what the profile shows.
  const candidates = withQualityVariety(withProfiles(buildCandidates(rng, 150, contacts, clock), base), clock);
  const jobs = buildJobs(clock);
  const campaigns = buildCampaigns(clock);
  const { apps, activities } = buildApplications(rng, candidates, jobs, campaigns, clock);
  const notes = buildNotes(rng, contacts, clock);
  const created: Activity[] = candidates.map((c) => ({
    type: 'candidate_created', candidateId: c.id, by: c.cvOwner, at: c.createdAt,
    detail: `Added to Talent Pool via ${c.source}`,
  }));
  const noted: Activity[] = notes.map((n) => ({
    type: 'note_added', by: n.createdBy, at: n.createdAt, detail: `Note added for ${n.name}`,
  }));
  const jds = withClients(buildJds());
  // Full JD details go on after the AI evaluations below (which read `jds`), so seeded scores stay the same.
  const detailedJds = withJdDetails(jds);
  const taxonomy = buildTaxonomy(candidates);
  const applications = withAiEvaluations(withHiringRecords(apps, clock), candidates, jobs, jds, taxonomy);
  const postedJobs = withJobPosts(jobs, detailedJds);
  const portal = withCandidateAccounts(candidates, applications, clock,
    (c) => jobsForCandidate(c, { jobs: postedJobs, jds: detailedJds, taxonomy, applications }).length > 0);
  // The matching showcase candidates go on last: they draw no rng and change no seeded figure built above.
  // The InApps interview-process demo (two jobs, rounds with results) goes on after the flow detail it refines; the
  // invitation emails are then re-written from the final interview records so their times always match.
  // Then no interviewer is double-booked and no round falls on a weekend (the InApps cards are already placed).
  const state = withMatchShowcase(withSeedInvites(withoutClashes(withInappsRounds(withFlowDetail(withDemoJobs({
    candidates: portal.candidates,
    applications,
    // Full job posts and JD details go on after the AI evaluations, so the seeded applicants and scores stay the same.
    // The showcase job goes on last so it draws no rng and has no applicants.
    jobs: [...postedJobs, buildShowcaseJob(clock.daysAgo)],
    campaigns,
    notes,
    activities: [...created, ...activities, ...noted].sort((a, b) => a.at.localeCompare(b.at)),
    users: [...buildUsers(clock), ...portal.users],
    jds: [...detailedJds, buildShowcaseJd()],
    taxonomy,
    prompts: [...buildPrompts(), ...buildEmailTemplates(), ...buildContentTemplates()],
    chats: [],
    emails: [],
    ui: { lang: 'en', careersLang: 'vi', piiUnlocked: false },
  }, base, (a, js) => withHiringRecords(a, clock, Object.fromEntries(js.map((j) => [j.id, j.hiringManager])))), base), base), base, (a) => INAPPS_DEMO_JOBS.includes(a.jobId)), base), base);
  // The workspace default pipeline starts as the InApps process (see domain/defaultPipeline).
  // Every job runs it; job-9 alone shortened its offer SLA (a critical hire): the demo's example of a job HR customized on purpose.
  const marked = state.jobs.map((j) => (j.id === 'job-9' ? { ...j, pipelineCustomized: true } : j));
  return { ...state, jobs: marked, defaultPipeline: initialDefaultPipeline() };
}
