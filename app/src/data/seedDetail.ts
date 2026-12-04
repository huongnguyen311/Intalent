import { fillTemplate, formatMoney, interviewTime, shortDate, TEMPLATE, templateSubject, templateText } from '../domain/hiring';
import { jobStageLabel } from '../domain/pipelineConfig';
import { roundLabel } from '../domain/rounds';
import { levelledTitle } from '../domain/filters';
import { hasCriteria, parseQuery, searchCandidates } from '../domain/scoring';
import { CAREERS_ACTOR, SOURCE_CV_UPLOAD, SOURCE_MANUAL } from '../domain/sources';
import { translate } from '../i18n/translate';
import { TITLE_STACKS } from './names';
import type {
  Activity, Application, Candidate, ChatMessage, CvBullet, CvCompetency, CvProject, DemoState, EducationEntry, Interview, Job, Offer,
  Prompt, Recommendation, Scorecard, SentEmail, WorkExperience,
} from '../domain/types';

/**
 * Demo detail on top of the base seed so every screen and flow has something to show: full CV profiles,
 * interview rounds in every state, offers in every state, the email log, the activity trail, AI Search history.
 * Deterministic and rng-free, so the base seed's random draws (and every figure built from them) are unchanged.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A seeded email's subject and body in Vietnamese (the language the system writes to candidates), filled like a real send. */
function seedMailText(tpl: Prompt, vars: Record<string, string>): { subject: string; body: string } {
  return { subject: fillTemplate(templateSubject(tpl, 'vi'), vars), body: fillTemplate(templateText(tpl, 'vi'), vars) };
}

/**
 * Invitation / reschedule placeholders read from the interview record itself, so the email always matches the round
 * it is about. The invitation went out for the round's first time (before any reschedule).
 */
function interviewMailVars(iv: Interview, job: Job | undefined, first = true): Record<string, string> {
  return {
    time: interviewTime(first ? iv.rescheduledFrom ?? iv.at : iv.at, 'vi'),
    oldTime: iv.rescheduledFrom ? interviewTime(iv.rescheduledFrom, 'vi') : '',
    place: iv.place || translate('vi', 'interview.placeTbc', { mode: translate('vi', `interview.mode.${iv.mode}`) }),
    round: roundLabel(iv, job, 'vi'),
  };
}

/**
 * Last pass over the seeded email log, after every step that books or replaces rounds (the InApps rounds replace the
 * flow detail's): an invitation whose round no longer exists is dropped, every invitation / reschedule email is
 * re-written from its interview record, and a round without an invitation gets one (plus the reschedule notice when
 * it was moved). The email_sent trail follows the log.
 */
export function withSeedInvites(s: DemoState, now: number): DemoState {
  const before = (ms: number) => Math.min(ms, now - 5 * 60_000);
  const apps = new Map(s.applications.map((a) => [a.id, a]));
  const tplOf = (id: string) => s.prompts.find((p) => p.id === id);
  const jobOf = (id: string) => s.jobs.find((j) => j.id === id);
  const dropped = new Set<string>();
  const kept: SentEmail[] = [];
  for (const e of s.emails) {
    const app = e.applicationId ? apps.get(e.applicationId) : undefined;
    if (!e.interviewId || !app) { kept.push(e); continue; }
    const iv = app.interviews?.find((i) => i.id === e.interviewId);
    const tpl = e.templateId ? tplOf(e.templateId) : undefined;
    const c = s.candidates.find((x) => x.id === app.candidateId);
    if (!iv || !c) { dropped.add(`${e.applicationId}|${e.at}`); continue; }
    if (!tpl) { kept.push(e); continue; }
    const job = jobOf(app.jobId);
    kept.push({ ...e, ...seedMailText(tpl, { name: c.name, job: job?.title ?? '', ...interviewMailVars(iv, job, e.templateId !== TEMPLATE.reschedule) }) });
  }
  const added: SentEmail[] = [];
  const acts: Activity[] = [];
  // Scheduling trail per application, built once (the log has thousands of rows).
  const trails = new Map<string, Activity[]>();
  for (const x of s.activities) {
    if (x.applicationId && (x.type === 'interview_scheduled' || x.type === 'interview_rescheduled')) trails.set(x.applicationId, [...(trails.get(x.applicationId) ?? []), x]);
  }
  const invite = tplOf(TEMPLATE.interview);
  const resched = tplOf(TEMPLATE.reschedule);
  for (const app of s.applications) {
    const c = s.candidates.find((x) => x.id === app.candidateId);
    if (!c?.email || !app.interviews?.length) continue;
    const job = jobOf(app.jobId);
    const trail = trails.get(app.id) ?? [];
    for (const iv of app.interviews) {
      const has = (tpl: string) => kept.some((e) => e.interviewId === iv.id && e.templateId === tpl);
      const push = (tpl: Prompt, id: string, at: number, first: boolean) => {
        const mail: SentEmail = {
          id, candidateId: c.id, applicationId: app.id, templateId: tpl.id, interviewId: iv.id, to: c.email,
          ...seedMailText(tpl, { name: c.name, job: job?.title ?? '', ...interviewMailVars(iv, job, first) }), by: iv.createdBy, at: iso(before(at)),
        };
        added.push(mail);
        acts.push({ type: 'email_sent', candidateId: c.id, applicationId: app.id, jobId: app.jobId, by: mail.by, at: mail.at, detail: `Email sent: ${mail.subject}` });
      };
      if (invite && !has(TEMPLATE.interview)) {
        const booked = trail.find((x) => x.type === 'interview_scheduled' && x.detail?.startsWith(iv.round));
        const at = booked ? Date.parse(booked.at) : Date.parse(iv.rescheduledFrom ?? iv.at) - 2 * DAY;
        push(invite, `mail-seed-inv-${iv.id}`, at + 60_000, true);
      }
      if (resched && iv.rescheduledFrom && !has(TEMPLATE.reschedule)) {
        const moved = trail.find((x) => x.type === 'interview_rescheduled' && x.detail?.startsWith(iv.round));
        if (moved) push(resched, `mail-seed-rs-${iv.id}`, Date.parse(moved.at) + 60_000, false);
      }
    }
  }
  if (!dropped.size && !added.length && kept.every((e, i) => e === s.emails[i])) return s;
  const activities = s.activities.filter((x) => !(x.type === 'email_sent' && dropped.has(`${x.applicationId}|${x.at}`)));
  // Re-written subjects keep the trail's "Email sent: …" line in step.
  const subjectAt = new Map(kept.map((e) => [`${e.applicationId}|${e.at}`, e.subject]));
  return {
    ...s,
    emails: [...kept, ...added].sort((x, y) => x.at.localeCompare(y.at)),
    activities: [
      ...activities.map((x) => {
        const subject = x.type === 'email_sent' ? subjectAt.get(`${x.applicationId}|${x.at}`) : undefined;
        return subject ? { ...x, detail: `Email sent: ${subject}` } : x;
      }),
      ...acts,
    ].sort((x, y) => x.at.localeCompare(y.at)),
  };
}
const MIL = 1_000_000;
/** Same id as AI_ACTOR in features/pipeline/useAiQueue (not imported: that module pulls in the store). */
const AI_ACTOR = 'InTalent AI';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (ms: number) => new Date(ms).toISOString();
/** Local "YYYY-MM-DDTHH:00", the zone-less stamp interviews use. */
const localHour = (ms: number) => {
  // Interviews happen in office hours (09:00-17:00): a slot that would fall at night or before work moves later to
  // the next working hour, so the demo never shows a 04:00 or 22:00 interview (and an upcoming one stays upcoming).
  const d = new Date(ms);
  const h = d.getHours();
  if (h >= 18) d.setDate(d.getDate() + 1);
  if (h >= 18 || h < 9) d.setHours(9 + (h % 3));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
};
/** "YYYY-MM" for `back` months before `base`. */
const monthsBack = (base: number, back: number) => {
  const d = new Date(base);
  const idx = d.getFullYear() * 12 + d.getMonth() - back;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
};
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-');

// ---------------------------------------------------------------- profiles

const RANKS = ['Intern', 'Junior', 'Middle', 'Senior', 'Lead', 'Principal', 'Architect'];
/** Matches YEARS_BY_SENIORITY in domain/scoring, so listing the jobs does not move anyone's experience score. */
const YEARS = [0, 1, 3, 6, 9, 12, 14];
/** Fictional past employers per client industry: outsourcing / software houses and a few product companies. */
const COMPANIES: Record<string, string[]> = {
  'E-commerce': ['Mekong Bytes Software', 'Sunrise Cart'],
  SaaS: ['Saigon Cloudworks', 'Lotus Peak Software'],
  Fintech: ['BlueRiver Pay', 'Delta Ledger Solutions'],
  Healthcare: ['Medilink Software', 'CareBridge Clinic Tech'],
  Logistics: ['Truong Son Freight Tech', 'PortLink Systems'],
  Education: ['EduSprout', 'Bright Classroom Labs'],
  'Real estate': ['HomeNest Digital', 'Riverside Proptech'],
  Travel: ['Lantern Travel Tech', 'Halong Bay Booking'],
};
/** Expected monthly rate (USD) per seniority rank, as in RANKS. */
const RATES = [400, 900, 1600, 2600, 3500, 4200, 5000];
/** Where candidates live: mostly near the Ho Chi Minh City and Da Nang offices, some elsewhere (remote / relocating). */
const CITIES = ['Ho Chi Minh City', 'Da Nang', 'Ho Chi Minh City', 'Hanoi', 'Da Nang', 'Can Tho'];
/** Delivery-management roles (no code): BA, PM, Scrum Master. */
const DELIVERY_TITLES = new Set(['Business Analyst', 'Project Manager', 'Scrum Master']);
/** The marketing arm's roles. */
const MARKETING_TITLES = new Set(['Performance Marketer', 'Content Marketer']);
/** Non-engineering roles: business schools, business certificates, no code projects. */
const BUSINESS_TITLES = new Set([...DELIVERY_TITLES, ...MARKETING_TITLES]);
/** Roles nobody holds below a level (no "Intern Solution Architect"): the seed lifts the candidate to it. */
const MIN_RANK: Record<string, number> = { 'Tech Lead': 4, 'Solution Architect': 6, 'Project Manager': 2, 'Scrum Master': 2 };
const TECH_SCHOOLS = [
  'Hanoi University of Science and Technology', 'Ho Chi Minh City University of Technology',
  'University of Information Technology (VNU-HCM)', 'Posts and Telecommunications Institute of Technology', 'FPT University',
];
const BUSINESS_SCHOOLS = ['Foreign Trade University', 'University of Economics Ho Chi Minh City', 'National Economics University'];

function education(c: Candidate, i: number, base: number): EducationEntry[] {
  const business = BUSINESS_TITLES.has(c.title);
  const degree = c.title === 'UI/UX Designer' ? 'B.A. Graphic Design'
    : MARKETING_TITLES.has(c.title) ? 'B.A. Marketing'
      : business ? (i % 2 ? 'B.Sc. Information Systems' : 'B.A. Business Administration')
        : i % 2 ? 'B.Eng. Software Engineering' : 'B.Sc. Computer Science';
  const schools = business ? BUSINESS_SCHOOLS : TECH_SCHOOLS;
  const rank = Math.max(0, RANKS.indexOf(c.seniority));
  return [{ degree, institution: schools[i % schools.length], year: String(new Date(base).getFullYear() - YEARS[rank] - (rank ? 0 : -1)) }];
}

function experience(c: Candidate, i: number, base: number): WorkExperience[] {
  const rank = RANKS.indexOf(c.seniority);
  const total = rank < 0 ? 3 : YEARS[rank];
  const months = Math.max(4, total * 12);
  const parts = total <= 1 ? [months] : total <= 6 ? [Math.round(months * 0.6)] : [Math.round(months * 0.5), Math.round(months * 0.3)];
  parts.push(months - parts.reduce((n, p) => n + p, 0));
  if (parts[parts.length - 1] <= 0) parts.pop();
  const domains = c.domains.length ? c.domains : ['SaaS'];
  const [s1, s2 = s1, s3 = s2] = c.skills;
  let back = 0;
  return parts.map((len, k) => {
    const domain = domains[k % domains.length];
    const company = COMPANIES[domain]?.[(i + k) % 2] ?? 'Saigon Cloudworks';
    const level = rank <= 0 ? '' : RANKS[Math.max(1, rank - k)];
    const title = rank === 0 ? `${c.title} Intern` : level === 'Middle' ? c.title : levelledTitle(level, c.title);
    const lead = k === 0 && rank >= 4 ? ` Led a team of ${3 + (i % 5)} people and ran weekly reviews.` : '';
    const entry: WorkExperience = {
      title,
      company,
      start: monthsBack(base, back + len),
      end: k === 0 ? '' : monthsBack(base, back),
      description: (MARKETING_TITLES.has(c.title)
        ? `Ran ${domain} campaigns for overseas clients with ${s1}, ${s2} and ${s3}, reporting results to the client every week.`
        : DELIVERY_TITLES.has(c.title)
          ? `Delivered ${domain} projects for overseas clients, working with ${s1}, ${s2} and ${s3} alongside a cross-functional team.`
          : `Built ${domain} products for overseas clients with ${s1}, ${s2} and ${s3} in a dedicated team.`) + lead,
    };
    back += len;
    return { ...entry, highlights: highlights(c, i, k, domain, rank) };
  });
}

// ---------------------------------------------------------------- original-document detail (bullets, projects...)

const STREETS = ['Nguyen Thi Minh Khai', 'Le Van Sy', 'Tran Hung Dao', 'Hai Ba Trung', 'Pham Van Dong', 'Vo Van Tan'];
const PROJECT_KINDS = ['Customer Portal', 'Payments Gateway', 'Analytics Dashboard', 'Mobile App', 'Order Platform', 'Partner API'];
const TECH_CERTS = [
  'AWS Certified Developer – Associate (2024)', 'Professional Scrum Master I (2023)', 'Google Cloud Associate Cloud Engineer (2022)',
  'Microsoft Certified: Azure Fundamentals (2021)', 'Oracle Certified Professional, Java SE 11 (2020)',
];
const DELIVERY_CERTS = ['Professional Scrum Master I (2024)', 'PMP – Project Management Professional (2022)', 'IIBA ECBA (2021)', 'Professional Scrum Product Owner I (2023)'];
const MARKETING_CERTS = ['Google Ads Search Certification (2024)', 'Google Analytics Certification (2023)', 'HubSpot Content Marketing (2022)', 'Meta Certified Media Buying Professional (2021)'];
const QA_CERTS = ['ISTQB Certified Tester Foundation Level (2023)', 'ISTQB Test Automation Engineer (2024)', 'Professional Scrum Master I (2022)'];
const DESIGN_CERTS = ['Google UX Design Certificate (2023)', 'NN/g UX Certification (2024)', 'Interaction Design Foundation – UI Design Patterns (2022)'];
const certsFor = (title: string) =>
  MARKETING_TITLES.has(title) ? MARKETING_CERTS : DELIVERY_TITLES.has(title) ? DELIVERY_CERTS
    : /QA/.test(title) ? QA_CERTS : title === 'UI/UX Designer' ? DESIGN_CERTS : TECH_CERTS;

function highlights(c: Candidate, i: number, k: number, domain: string, rank: number): CvBullet[] {
  const [s1, s2 = s1, s3 = s2] = c.skills;
  const users = 20 + ((i * 7 + k * 13) % 180);
  const pct = 15 + ((i + k * 5) % 40);
  if (MARKETING_TITLES.has(c.title)) {
    return [
      { text: `Planned and ran ${domain} campaigns for overseas clients, from brief to monthly report.` },
      { text: `Achievements:`, sub: [
        `Raised conversion rate ${pct}% across ${3 + (i % 6)} client accounts.`,
        `Cut cost per lead from USD ${18 + (i % 9)} to USD ${9 + (i % 5)} in two quarters.`,
        `Built weekly reports in GA4 and Looker Studio that the clients read before every call.`,
      ] },
      { text: `Worked with ${s1} and ${s2} day to day, and with designers and writers on creatives.` },
      ...(k === 0 && rank >= 3 ? [{ text: `Coached ${2 + (i % 4)} junior marketers; set up campaign checklists.` }] : []),
    ];
  }
  if (DELIVERY_TITLES.has(c.title)) {
    return [
      { text: `Ran ${domain} projects for clients in Singapore, Australia and the US, from discovery to go-live.` },
      { text: `Achievements:`, sub: [
        `Delivered ${8 + (i % 12)} releases on time with a dedicated team of ${5 + (i % 8)}.`,
        `Shortened the sprint-to-release cycle from ${4 + (i % 3)} to ${2 + (i % 2)} weeks.`,
        `Kept client satisfaction at ${4 + ((i % 2) ? 0.5 : 0.7)}/5 across ${2 + (i % 4)} contract renewals.`,
      ] },
      { text: `Ran workshops with clients to turn business needs into user stories, scope and acceptance criteria in ${s1}.` },
      ...(k === 0 && rank >= 3 ? [{ text: `Coached ${2 + (i % 4)} junior BAs / PMs; set up onboarding and playbooks.` }] : []),
    ];
  }
  return [
    { text: `Built and maintained ${domain} features with ${s1} and ${s2}, serving ${users}k+ monthly active users.` },
    { text: `Key results:`, sub: [
      `Cut p95 API latency from ${600 + (i % 5) * 80} ms to ${180 + (i % 4) * 30} ms by caching and query tuning.`,
      `Raised automated test coverage from ${35 + (i % 15)}% to ${75 + (i % 15)}%.`,
      `Reduced cloud cost ${pct}% by right-sizing services and cleaning up unused resources.`,
    ] },
    { text: `Worked with ${s3}, CI/CD pipelines, code review and trunk-based development in a team of ${4 + (i % 6)} engineers.` },
    { text: `Wrote technical design documents and worked closely with product owners, QA and designers in two-week sprints.` },
    ...(k === 0 && rank >= 3 ? [{ text: `Mentored ${2 + (i % 4)} junior developers and ran the weekly architecture review.` }] : []),
  ];
}

function competencies(c: Candidate): CvCompetency[] {
  const domains = c.domains.length ? c.domains.join(', ') : 'SaaS';
  if (BUSINESS_TITLES.has(c.title)) {
    const marketing = MARKETING_TITLES.has(c.title);
    return [
      marketing
        ? { label: 'Campaigns & Growth', text: 'Paid and organic channels, funnel analysis, A/B testing and monthly KPI reports.' }
        : { label: 'Delivery & Planning', text: 'Scope and backlog, sprint planning, estimation, risk and change management.' },
      { label: 'Client Communication', text: 'Client calls and workshops in English, status reports and cross-team alignment.' },
      { label: 'Tools', text: c.skills.join(', ') },
      { label: 'Domain Knowledge', text: domains },
    ];
  }
  return [
    { label: 'Programming & Frameworks', text: c.skills.slice(0, 4).join(', ') },
    { label: 'Architecture & Practices', text: 'Clean architecture, REST / GraphQL APIs, unit and integration testing, code review.' },
    { label: 'Cloud & DevOps', text: (c.techStack?.length ? c.techStack : ['Docker', 'GitHub Actions', 'AWS (EC2, S3, RDS)']).join(', ') },
    { label: 'Domain Knowledge', text: domains },
    { label: 'Ways of Working', text: 'Agile / Scrum, technical documentation, mentoring, cross-functional collaboration.' },
  ];
}

function projects(c: Candidate, i: number, base: number): CvProject[] {
  const rank = RANKS.indexOf(c.seniority);
  if (BUSINESS_TITLES.has(c.title) || rank < 2) return [];
  const domains = c.domains.length ? c.domains : ['SaaS'];
  return [0, 1].map((k) => {
    const kind = PROJECT_KINDS[(i + k * 2) % PROJECT_KINDS.length];
    return {
      name: `${domains[k % domains.length]} ${kind}`,
      role: k === 0 && rank >= 3 && !/Lead|Architect/.test(c.title) ? 'Tech Lead' : c.title,
      period: `${month(monthsBack(base, 10 + k * 14))} – ${month(monthsBack(base, k * 14))}`,
      description: `Delivered ${/^[aeiou]/i.test(kind) ? 'an' : 'a'} ${kind.toLowerCase()} for a client with ${50 + ((i * 11) % 400)}k users: requirements, design, build, release and support. Team of ${5 + (i % 5)}.`,
      tech: c.skills.slice(k, k + 4),
    };
  });
}
const month = (m: string) => m.replace('-', '/');

/**
 * The base seed draws skills from the whole vocabulary; this gives each candidate a stack that fits the role
 * (one of the role's variants, by index, as many skills as were drawn) and lifts the level to the role's floor.
 * Rng-free, so every later draw is unchanged. The CV line the base seed wrote follows.
 */
function withRoleStack(c: Candidate, i: number): Candidate {
  const variants = TITLE_STACKS[c.title];
  if (!variants) return c;
  const stack = variants[i % variants.length];
  const skills = stack.slice(0, Math.min(stack.length, Math.max(3, c.skills.length)));
  const rank = RANKS.indexOf(c.seniority);
  const floor = MIN_RANK[c.title] ?? 0;
  const seniority = rank >= 0 && rank < floor ? RANKS[floor] : c.seniority;
  const cv = c.cv.startsWith(`${c.title} (`) ? `${c.title} (${seniority}). Skills: ${skills.join(', ')}.` : c.cv;
  return { ...c, skills, seniority, cv };
}

/**
 * Full CV profile (headline, summary, jobs, education...) for every candidate except about half of the
 * manually added ones, which stay bare the way a quick intake form leaves them. With `roleStacks` (the base
 * pool), skills and level are first fitted to the role; hand-written candidates pass `false` to keep theirs.
 */
export function withProfiles(candidates: Candidate[], base: number, { roleStacks = true }: { roleStacks?: boolean } = {}): Candidate[] {
  return candidates.map((raw, i) => {
    const c = roleStacks ? withRoleStack(raw, i) : raw;
    if (c.source === SOURCE_MANUAL && i % 2 === 0) return c;
    const rank = RANKS.indexOf(c.seniority);
    const years = rank < 0 ? 3 : YEARS[rank];
    const focus = c.skills.slice(0, 3).join(', ');
    return {
      ...c,
      headline: `${levelledTitle(c.seniority, c.title)} · ${focus}`,
      location: CITIES[i % CITIES.length],
      summary: years
        ? `${levelledTitle(c.seniority, c.title)} with ${years}+ years in ${c.domains.join(' and ')}. Works mainly with ${focus}.`
        : `${c.title} intern in ${c.domains.join(' and ')}, learning ${focus}.`,
      linkedin: `https://linkedin.example.com/in/${slug(c.name)}-${c.id.slice(-3)}`,
      primarySkills: c.skills.slice(0, 3),
      secondarySkills: c.skills.slice(3),
      openToWork: i % 4 !== 3,
      // Every third candidate has not shared a rate ("Contact for rate"); the rest vary a little around their level.
      expectedRate: i % 3 === 2 ? undefined : (RATES[rank < 0 ? 2 : rank] ?? 1600) + (i % 5) * 100,
      // Most candidates state a start date 1-8 weeks out; every fourth has not said.
      availableFrom: i % 4 === 1 ? undefined : new Date(base + ((i % 8) + 1) * 7 * 86_400_000).toISOString().slice(0, 10),
      experience: experience(c, i, base),
      education: education(c, i, base),
      address: `${12 + ((i * 37) % 400)} ${STREETS[i % STREETS.length]} Street, District ${1 + (i % 10)}, ${CITIES[i % CITIES.length]}`,
      competencies: competencies(c),
      projects: projects(c, i, base),
      certifications: certsFor(c.title).filter((_, k) => (i + k) % 2 === 0).slice(0, 1 + (i % 3)),
      languages: ['Vietnamese — Native', `English — ${c.english || 'Intermediate'}`, ...(i % 5 === 0 ? ['Japanese — JLPT N3'] : [])],
    };
  });
}

// ---------------------------------------------------------------- interviews and offers

const scorecard = (by: string, at: number, k: number, recommendation: Recommendation, note: string): Scorecard => ({
  by, at: iso(at), recommendation, note,
  scores: { technical: 3 + (k % 3 === 0 ? 1 : 0), communication: 3 + (k % 2), problem: 4 - (k % 3 === 2 ? 1 : 0), culture: 4 },
});

/**
 * Assessment cards rotate through three situations: the test booked for the coming days, a test marked "yes" that
 * waits for the move on, and a test sat but still waiting for the Interviewer's (u-quang) marking.
 */
function assessmentRounds(a: Application, k: number, now: number): Interview[] {
  const entered = Date.parse(a.stageEnteredAt);
  const mid = Math.floor((entered + now) / 2);
  const test = { id: `int-${a.id}-1`, round: 'Assessment', stage: 'assessment' as const, durationMin: 90, mode: 'online' as const,
    place: 'https://meet.example.com/intalent', interviewers: ['u-quang'], createdBy: a.addedBy, scorecards: [] as Scorecard[] };
  switch (k % 3) {
    case 0: return [{ ...test, at: localHour(now + DAY * (1 + (k % 2)) + 2 * HOUR), status: 'scheduled' }];
    case 1: return [{ ...test, at: localHour(mid), status: 'done',
      scorecards: [scorecard('u-quang', Math.min(now, mid + 2 * HOUR), k, 'yes', 'Test passed: clean solution with tests. Ready for the technical interview.')] }];
    default: return [{ ...test, at: localHour(mid), status: 'done' }];
  }
}

/**
 * Technical Interview cards rotate through four situations: a passed test with the technical round coming up, a
 * finished technical round still waiting for one panel member's scorecard (nothing later booked before the decision),
 * a cancelled-and-rebooked round, and a round later today. The Interviewer account (u-quang) sits on all of
 * them, so "My interviews" is full.
 */
function interviewRounds(a: Application, k: number, now: number, manager: string): Interview[] {
  const entered = Date.parse(a.stageEnteredAt);
  const mid = Math.floor((entered + now) / 2);
  const lead = a.interviews?.[0]?.interviewers[0] ?? 'u-huy';
  const panel = (...ids: string[]) => [...new Set(ids)];
  const base = { durationMin: 60, createdBy: a.addedBy, scorecards: [] as Scorecard[] };
  const tech = { ...base, round: 'Technical Interview', stage: 'interview' as const };
  const id = (n: number) => `int-${a.id}-${n}`;
  const meet = 'https://meet.example.com/intalent';
  switch (k % 4) {
    case 0: {
      // The test was marked before the card moved into Technical Interview.
      const testAt = entered - 5 * HOUR;
      return [
        { ...base, id: id(1), round: 'Assessment', stage: 'assessment', at: localHour(testAt), durationMin: 90, mode: 'online', place: meet, interviewers: ['u-quang'], status: 'done',
          scorecards: [scorecard('u-quang', testAt + 2 * HOUR, k, 'yes', 'Test passed: solid fundamentals. Move to the technical interview.')],
          result: { outcome: 'pass', by: a.addedBy, at: iso(testAt + 3 * HOUR) } },
        { ...tech, id: id(2), at: localHour(now + DAY * (1 + (k % 3)) + 2 * HOUR), mode: 'online', place: meet,
          interviewers: panel(lead, 'u-quang', 'u-hoa'), status: 'scheduled' },
      ];
    }
    case 1:
      return [
        { ...tech, id: id(1), at: localHour(mid), mode: 'onsite', place: 'Meeting room 2',
          interviewers: panel('u-quang', manager), status: 'done',
          scorecards: [scorecard(manager, Math.min(now, mid + 2 * HOUR), k, k % 8 === 1 ? 'strong_yes' : 'yes', 'Good system design answers; a bit quiet in the live coding part.')] },
      ];
    case 2:
      return [
        { ...tech, id: id(1), at: localHour(entered + DAY), mode: 'onsite', place: 'Meeting room 3',
          interviewers: panel(lead, 'u-quang'), status: 'cancelled' },
        { ...tech, id: id(2), at: localHour(now + 2 * DAY + 3 * HOUR), mode: 'online', place: meet,
          interviewers: panel(lead, 'u-quang'), status: 'scheduled' },
      ];
    default:
      return [
        { ...tech, id: id(1), at: localHour(now + 3 * HOUR), mode: 'online', place: meet,
          interviewers: panel('u-quang', lead), status: 'scheduled' },
      ];
  }
}

/**
 * Manager Interview cards: the technical round is behind them (scored, or still waiting on the Interviewer) and the
 * round with the job's hiring manager is today, tomorrow or next week, so "My interviews" has both halves filled.
 */
function finalRounds(a: Application, k: number, now: number, manager: string): Interview[] {
  const base = { durationMin: 60, createdBy: a.addedBy, scorecards: [] as Scorecard[] };
  const id = (n: number) => `int-${a.id}-${n}`;
  const tech = Date.parse(localHour(now - DAY * (3 + k)));
  const scored = k % 2 === 0;
  const upcoming = [now + 2 * HOUR, now + DAY + HOUR, now + 6 * DAY, now + 2 * DAY + 5 * HOUR][k % 4];
  return [
    { ...base, id: id(1), round: 'Technical Interview', stage: 'interview', at: localHour(tech), mode: k % 2 ? 'onsite' : 'online',
      place: k % 2 ? 'Meeting room 2' : 'https://meet.example.com/intalent', interviewers: ['u-quang', 'u-huy', 'u-hoa'], status: 'done',
      scorecards: [
        scorecard('u-huy', tech + 2 * HOUR, k, 'yes', 'Clear on fundamentals; asked good questions about the team.'),
        // The Super Admin sat in too: scored half of them, so their own "My interviews" shows both states.
        ...(k % 2 ? [scorecard('u-hoa', tech + 4 * HOUR, k + 2, 'yes', 'Good culture fit; salary expectation within budget.')] : []),
        ...(scored ? [scorecard('u-quang', tech + 3 * HOUR, k + 1, k % 4 === 0 ? 'strong_yes' : 'yes', 'Strong debugging; solid on testing and code review habits.')] : []),
      ],
      // Passed (Đạt) on the panel's first cards, which moved the card on to the Manager Interview.
      result: { outcome: 'pass', by: a.addedBy, at: iso(tech + 5 * HOUR) } },
    { ...base, id: id(2), round: 'Manager Interview', stage: 'final_interview', at: localHour(upcoming), mode: k % 3 === 2 ? 'phone' : 'onsite',
      place: k % 3 === 2 ? '' : 'Meeting room 1', interviewers: [...new Set([manager, 'u-hoa'])], status: 'scheduled' },
  ];
}

/** Candidates turned down after the Technical Interview keep the round and the "no" scorecards that led to it. */
function rejectedRounds(a: Application, k: number): Interview[] {
  const at = Date.parse(localHour(Date.parse(a.stageEnteredAt) - 2 * DAY));
  const strong = k % 2 === 1;
  return [{
    id: `int-${a.id}-1`, round: 'Technical Interview', stage: 'interview', at: localHour(at), durationMin: 60, mode: 'online',
    place: 'https://meet.example.com/intalent', interviewers: ['u-quang', 'u-nam', 'u-hoa'], status: 'done', createdBy: a.addedBy,
    scorecards: [
      { ...scorecard('u-hoa', at + HOUR, k, 'no', 'Agree with the panel: not ready for this level yet.'), scores: { technical: 2, communication: 3, problem: 2, culture: 3 } },
      { ...scorecard('u-quang', at + 2 * HOUR, k, strong ? 'strong_no' : 'no', strong
        ? 'Could not explain the projects on the CV; struggled with basic data structures.'
        : 'Fine on syntax but weak on system design for this level.'), scores: { technical: 2, communication: 3, problem: 2, culture: 3 } },
      ...(k % 3 === 0 ? [] : [{ ...scorecard('u-nam', at + 3 * HOUR, k, 'no', 'Not the seniority we need right now; keep in the pool.'), scores: { technical: 2, communication: 3, problem: 3, culture: 4 } }]),
    ],
  }];
}

/** Offers are made in VND (payroll currency), also on jobs advertised in USD: those convert at about 25,000 ₫/USD. */
const VND_PER_USD = 25_000;

function offerAmount(job: Job | undefined, k: number): Pick<Offer, 'salary' | 'currency'> {
  const rate = job?.currency === 'USD' ? VND_PER_USD : 1;
  const lo = job?.salaryMin ? job.salaryMin * rate : 40 * MIL;
  const hi = job?.salaryMax ? job.salaryMax * rate : 50 * MIL;
  return { salary: Math.round((lo + (hi - lo) * (0.4 + 0.15 * (k % 4))) / MIL) * MIL, currency: 'VND' };
}

/** Offer-stage cards rotate draft / sent / declined; hires keep their accepted offer, priced from the job. */
function offerFor(a: Application, job: Job | undefined, k: number, now: number): Offer | undefined {
  if (!a.offer) return a.offer;
  const priced = { ...a.offer, ...offerAmount(job, k) };
  if (a.stage !== 'offer') return priced;
  const { sentAt: _sent, respondedAt: _resp, ...draft } = priced;
  switch (k % 3) {
    case 0: return { ...draft, status: 'draft', note: 'Waiting for the hiring manager to confirm the start date.' };
    case 1: return { ...priced, status: 'sent' };
    default: return { ...priced, status: 'declined', respondedAt: iso(now - DAY), declineReason: 'Accepted a counter-offer from current employer' };
  }
}

// ---------------------------------------------------------------- flow detail

const ANSWERS: Record<string, string[]> = {
  'q-notice': ['30 days', '2 weeks', 'Available now'],
  'q-lead': ['I lead 4 engineers today', 'Mentored 2 juniors, no formal lead role yet', 'Led a squad of 6 for two years'],
};

const CHAT_QUERIES: Array<[days: number, text: string]> = [
  [9, 'Senior React developer, SaaS, Advanced English'],
  [3, 'Tìm dev Flutter senior có kinh nghiệm Fintech'],
  [1, 'Java backend 5 years Healthcare'],
];

/** Emails, activities, interviews, offers, answers, notes and chats layered on the base seed. */
export function withFlowDetail(s: DemoState, now: number): DemoState {
  const jobOf = (id: string) => s.jobs.find((j) => j.id === id);
  const candOf = (id: string) => s.candidates.find((c) => c.id === id);
  const userName = (id: string) => s.users.find((u) => u.id === id)?.name ?? id;
  const before = (ms: number) => Math.min(ms, now - 5 * 60_000);
  const emails: SentEmail[] = [];
  const acts: Activity[] = [];

  // Pass 1: shape each application.
  const portal = new Set(s.users.flatMap((u) => (u.candidateId ? [u.candidateId] : [])));
  let ivK = 0;
  let testK = 0;
  let finalK = 0;
  let rejK = 0;
  let offerK = 0;
  const applications = s.applications.map((a): Application => {
    const job = jobOf(a.jobId);
    let next: Application = a;
    if (a.via === 'careers' && job?.questions?.length) {
      next = { ...next, answers: job.questions.map((q, n) => ({
        questionId: q.id, label: q.label,
        answer: q.type === 'yesno' ? ((a.id.charCodeAt(a.id.length - 1) + n) % 3 ? 'Yes' : 'No') : (ANSWERS[q.id] ?? ['See my CV'])[Number(a.id.slice(-1)) % 3] ?? 'See my CV',
      })) };
    }
    if (a.stage === 'rejected' && a.rejectedReason) {
      next = { ...next, history: next.history.map((h, n) => (n === next.history.length - 1 ? { ...h, note: a.rejectedReason } : h)) };
    }
    const manager = job?.hiringManager ?? 'u-nam';
    if (a.stage === 'assessment') next = { ...next, interviews: assessmentRounds(a, testK++, now) };
    if (a.stage === 'interview') next = { ...next, interviews: interviewRounds(a, ivK++, now, manager) };
    if (a.stage === 'final_interview') next = { ...next, interviews: finalRounds(a, finalK++, now, manager) };
    // Only a card that reached the Technical Interview was turned down in one.
    const interviewed = a.history.some((h) => h.stage === 'interview');
    if (a.stage === 'rejected' && interviewed && !a.interviews?.length && rejK++ % 3 !== 2) next = { ...next, interviews: rejectedRounds(a, rejK) };
    // A candidate with a portal login always has a sent offer, so the demo can accept or decline it from /me.
    if (a.offer) next = { ...next, offer: offerFor(a, job, a.stage !== 'offer' ? offerK : portal.has(a.candidateId) ? 1 : offerK++, now) };
    return next;
  });

  // Pass 2: the email log and activity trail each application implies.
  for (const a of applications) {
    const job = jobOf(a.jobId);
    const c = candOf(a.candidateId);
    if (!job || !c) continue;
    const ref = { candidateId: c.id, applicationId: a.id, jobId: job.id };
    const log = (type: Activity['type'], by: string, at: number, detail: string) => acts.push({ type, ...ref, by, at: iso(before(at)), detail });
    // `extra` marks what the system sent by itself (acknowledgements, stage notices); invitations are ticked by whoever schedules.
    const mail = (templateId: string, by: string, at: number, vars: Record<string, string>, extra: Pick<SentEmail, 'auto' | 'interviewId'> = { auto: true }) => {
      const tpl = s.prompts.find((p) => p.id === templateId);
      if (!tpl || !c.email) return;
      // Written in Vietnamese, like every email the system sends to candidates.
      const { subject, body } = seedMailText(tpl, { name: c.name, job: job.title, ...vars });
      const when = iso(before(at));
      emails.push({ id: `mail-seed-${emails.length + 1}`, ...ref, templateId, ...extra, to: c.email, subject, body, by, at: when });
      acts.push({ type: 'email_sent', ...ref, by, at: when, detail: `Email sent: ${subject}` });
    };

    for (const [n, ev] of (a.aiEvaluations ?? []).entries()) log('ai_evaluated', AI_ACTOR, Date.parse(ev.at) + 60_000, `AI evaluation v${n + 1}: ${ev.score}`);
    if (a.via === 'careers') mail(TEMPLATE.received, CAREERS_ACTOR, Date.parse(a.addedAt) + 60_000, {});
    const screening = a.history.find((h) => h.stage === 'screening');
    if (screening && Number(a.id.slice(-1)) % 2 === 0) mail(TEMPLATE.update, screening.by, Date.parse(screening.at) + 30 * 60_000, { stage: jobStageLabel(job, 'screening', 'vi') });

    let booked = Date.parse(a.history.find((h) => h.stage === 'interview')?.at ?? a.stageEnteredAt);
    for (const iv of a.interviews ?? []) {
      const start = Date.parse(iv.at);
      // Booked a few days ahead, never after the round itself, never before the previous booking.
      const bookedAt = before(Math.max(booked, Math.min(start - 3 * DAY, start - 2 * HOUR)));
      log('interview_scheduled', iv.createdBy, bookedAt, `${iv.round} scheduled for ${interviewTime(iv.at)}`);
      mail(TEMPLATE.interview, iv.createdBy, bookedAt + 60_000, interviewMailVars(iv, job), { interviewId: iv.id });
      if (iv.status === 'cancelled') log('interview_cancelled', iv.createdBy, Math.min(start - HOUR, bookedAt + 6 * HOUR), `${iv.round} cancelled`);
      for (const sc of iv.scorecards) log('scorecard_submitted', sc.by, Date.parse(sc.at), `Scorecard for ${iv.round}: ${sc.recommendation}`);
      booked = bookedAt + HOUR;
    }

    const o = a.offer;
    if (o) {
      const created = Date.parse(o.sentAt ?? o.updatedAt) - 4 * HOUR;
      log('offer_updated', o.createdBy, created, 'Offer created');
      if (o.sentAt) {
        log('offer_updated', o.createdBy, Date.parse(o.sentAt), 'Offer sent');
        mail(TEMPLATE.offer, o.createdBy, Date.parse(o.sentAt) + 60_000, {
          salary: formatMoney(o.salary, o.currency), startDate: shortDate(o.startDate), validUntil: shortDate(o.validUntil), portalLink: '/careers/login',
        }, {});
      }
      if (o.respondedAt) log('offer_updated', o.createdBy, Date.parse(o.respondedAt), o.status === 'accepted' ? 'Offer accepted' : `Offer declined: ${o.declineReason}`);
    }
    if (a.handoff) log('handed_off', a.handoff.by, Date.parse(a.handoff.at), `Handed off to ${a.handoff.target}`);
    if (a.stage === 'rejected' && Number(a.id.slice(-1)) % 3 !== 0) mail(TEMPLATE.rejection, a.history[a.history.length - 1].by, Date.parse(a.stageEnteredAt) + 20 * 60_000, {});
  }

  // Talent Pool housekeeping: owner hand-overs, CV re-uploads merged into existing profiles, notes linked to profiles.
  const staff = s.users.filter((u) => u.role !== 'Candidate' && u.role !== 'Super Admin').map((u) => u.id);
  for (const c of s.candidates.filter((_, i) => i % 37 === 4)) {
    const from = staff.find((u) => u !== c.cvOwner)!;
    acts.push({ type: 'owner_transferred', candidateId: c.id, by: 'u-thu', at: iso(before(Date.parse(c.createdAt) + 3 * DAY)),
      detail: `CV owner changed from ${userName(from)} to ${userName(c.cvOwner)}`, from, to: c.cvOwner });
  }
  for (const c of s.candidates.filter((x) => x.source === SOURCE_CV_UPLOAD).slice(0, 3)) {
    acts.push({ type: 'candidate_merged', candidateId: c.id, by: c.cvOwner, at: iso(before(Date.parse(c.createdAt) + 5 * DAY)),
      detail: `Existing profile updated via ${SOURCE_CV_UPLOAD}` });
  }
  const linked: Record<string, string> = { 'note-03': s.candidates[11]?.id, 'note-07': s.candidates[46]?.id };
  const notes = s.notes.map((n) => {
    const cid = linked[n.id];
    if (!cid) return n;
    acts.push({ type: 'note_converted', candidateId: cid, by: n.createdBy, at: iso(before(Date.parse(n.createdAt) + DAY)), detail: 'Note linked to existing profile' });
    return { ...n, convertedToCandidateId: cid };
  });

  // Candidate portal: the logged-in candidates uploaded a new CV; the first also changed contact details.
  for (const u of s.users.filter((x) => x.candidateId)) {
    const c = candOf(u.candidateId!);
    const latest = c?.cvVersions?.[c.cvVersions.length - 1];
    if (!c || !latest) continue;
    acts.push({ type: 'candidate_self_update', candidateId: c.id, by: u.id, at: latest.at, detail: `New CV uploaded: ${latest.fileName}` });
    if (c.suggestions?.length) acts.push({ type: 'candidate_self_update', candidateId: c.id, by: u.id, at: iso(Date.parse(latest.at) + HOUR), detail: 'Candidate updated phone, location' });
  }

  // AI Search history: real answers from the seeded pool.
  const chats: ChatMessage[] = CHAT_QUERIES.flatMap(([days, text], n) => {
    const at = iso(now - days * DAY);
    const req = parseQuery(text, s.taxonomy);
    const hits = hasCriteria(req) ? searchCandidates(s.candidates, req) : [];
    const sessionId = `chat-seed-${n + 1}`;
    return [
      { sessionId, role: 'user' as const, text, at },
      { sessionId, role: 'assistant' as const, at,
        text: hits.length ? translate('en', 'assistant.reply.found', { count: hits.length }) : translate('en', 'assistant.reply.none'),
        results: hits.map((h) => ({ candidateId: h.candidate.id, score: h.score, reason: h.reason })) },
    ];
  });

  return {
    ...s,
    applications,
    notes,
    // The base seed already covers every campaign status (camp-7 is paused).
    activities: [...s.activities, ...acts].sort((x, y) => x.at.localeCompare(y.at)),
    emails: emails.sort((x, y) => x.at.localeCompare(y.at)),
    chats: [...s.chats, ...chats],
  };
}
