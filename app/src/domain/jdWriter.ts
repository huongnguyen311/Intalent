import { extractSkills, ROLE_STACKS } from './techVocab';
import type { JdInput } from './types';
import type { Requirements } from './scoring';

/**
 * Simulated AI writing help for job posts. It runs on rules, not a model: "draft" builds text from
 * the JD / job fields, "rewrite" tidies whatever the user typed into clean bullet points.
 */

const BULLET = /^\s*(?:[-*•–·]|\d+[.)])\s*/;

/** Template ids (stored with the prompts) holding the company's default job-post sections. */
export const CONTENT_TEMPLATE = {
  whyLove: 'content-why-love',
  additionalInfo: 'content-additional-info',
} as const;

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** "Your skills and experience" from the JD's requirements. */
export function draftSkillsExperience(req: Requirements): string {
  const lines: string[] = [];
  const level = req.seniority ? `${req.seniority}-level` : '';
  if (req.years) lines.push(`${req.years}+ years of professional experience${level ? ` at ${level}` : ''}`);
  else if (level) lines.push(`Proven experience at ${level}`);
  if (req.stack.length) lines.push(`Strong hands-on skills in ${list(req.stack.slice(0, 4))}`);
  if (req.stack.length > 4) lines.push(`Good to have: ${list(req.stack.slice(4, 8))}`);
  if (req.domains?.length) lines.push(`Experience building products in ${list(req.domains)}`);
  lines.push(req.english ? `${req.english} English, able to work directly with international clients` : 'Good English communication skills');
  lines.push('Ownership mindset, clear communication and a habit of writing clean, tested code');
  return lines.map((l) => `- ${l}`).join('\n');
}

export interface JobFacts {
  location?: string;
  employment?: string;
  level?: string;
}

/** "Additional information": the job's practical facts, then the company default lines. */
export function draftAdditionalInfo(job: JobFacts, template = ''): string {
  const lines: string[] = [];
  if (job.location) lines.push(`Working location: ${job.location}`);
  if (job.employment) lines.push(`Employment type: ${job.employment}`);
  if (job.level) lines.push(`Level: ${job.level}`);
  const facts = lines.map((l) => `- ${l}`).join('\n');
  return [facts, template.trim()].filter(Boolean).join('\n');
}

const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Tidy free text into one bullet per point: splits run-on lines, trims filler, drops duplicates. */
export function rewritePoints(text: string): string {
  const seen = new Set<string>();
  return text
    .split(/\n|;\s+|(?<=[.!?])\s+(?=[A-Z])/)
    .map((l) => l.replace(BULLET, '').replace(/\s+/g, ' ').trim())
    .map((l) => l.replace(/^(?:we are looking for someone who|you should|you must|must have|candidates? should)\s+/i, ''))
    .map((l) => sentenceCase(l.replace(/[.;,]+$/, '')))
    .filter((l) => {
      const key = l.toLowerCase();
      if (!l || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((l) => `- ${l}`)
    .join('\n');
}

/** Split post text into paragraphs and bullet lists for display. */
export function textBlocks(text: string): Array<{ kind: 'p'; text: string } | { kind: 'ul'; items: string[] }> {
  const out: Array<{ kind: 'p'; text: string } | { kind: 'ul'; items: string[] }> = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (BULLET.test(line)) {
      const item = line.replace(BULLET, '');
      const last = out[out.length - 1];
      if (last?.kind === 'ul') last.items.push(item);
      else out.push({ kind: 'ul', items: [item] });
    } else out.push({ kind: 'p', text: line });
  }
  return out;
}

/**
 * What the simulated AI "knows" about common roles: the stack, the usual business domains, the core duties and
 * a nice-to-have line. The first profile whose pattern matches the title wins; unknown roles get generic copy.
 */
interface RoleProfile { re: RegExp; skills: string[]; domains: string[]; duties: string[]; nice: string[] }
const ROLE_PROFILES: RoleProfile[] = [
  { re: /\bjava\b(?!script)|spring/i, skills: ['Java', 'Spring Boot', 'Hibernate', 'MySQL', 'PostgreSQL', 'REST APIs', 'Microservices', 'Docker'], domains: ['Fintech', 'E-commerce'],
    duties: ['Design, build and maintain Java / Spring Boot services and REST APIs', 'Model data and write efficient SQL with JPA / Hibernate', 'Break features into well-tested microservices that scale', 'Investigate and fix production issues, and improve performance and reliability'],
    nice: ['Kafka', 'Redis', 'Kubernetes', 'AWS'] },
  { re: /\.net|c#|asp\.?net/i, skills: ['C#', '.NET', 'ASP.NET Core', 'Entity Framework', 'SQL Server', 'REST APIs', 'Azure'], domains: ['Fintech', 'SaaS'],
    duties: ['Build and maintain .NET services and REST APIs', 'Design SQL Server schemas and write efficient queries', 'Write unit and integration tests for every feature', 'Troubleshoot and tune production systems'],
    nice: ['Azure DevOps', 'RabbitMQ', 'Docker'] },
  { re: /node|nest/i, skills: ['Node.js', 'TypeScript', 'NestJS', 'PostgreSQL', 'Redis', 'REST APIs', 'Docker'], domains: ['E-commerce', 'SaaS'],
    duties: ['Design and build Node.js / NestJS services and APIs', 'Model data in PostgreSQL and keep queries fast', 'Write automated tests and keep the CI pipeline green', 'Monitor, debug and improve production services'],
    nice: ['Kafka', 'GraphQL', 'AWS', 'Kubernetes'] },
  { re: /python|django|fastapi/i, skills: ['Python', 'Django', 'FastAPI', 'PostgreSQL', 'REST APIs', 'Docker', 'Celery'], domains: ['SaaS', 'Healthcare'],
    duties: ['Build Python services and REST APIs with Django / FastAPI', 'Design data models and background jobs', 'Write clean, tested and well-documented code', 'Improve performance and reliability in production'],
    nice: ['AWS', 'Redis', 'Kubernetes'] },
  { re: /\bphp\b|laravel/i, skills: ['PHP', 'Laravel', 'MySQL', 'REST APIs', 'Redis', 'Docker'], domains: ['E-commerce', 'SaaS'],
    duties: ['Build and maintain PHP / Laravel features and APIs', 'Design MySQL schemas and optimise queries', 'Write tests and review teammates\' code', 'Fix production issues quickly and safely'],
    nice: ['Vue', 'AWS', 'Elasticsearch'] },
  { re: /golang|\bgo (developer|engineer)\b/i, skills: ['Go', 'gRPC', 'PostgreSQL', 'Redis', 'Kafka', 'Docker', 'Kubernetes'], domains: ['Fintech', 'Logistics'],
    duties: ['Build high-throughput Go services', 'Design gRPC / REST interfaces between services', 'Own observability: metrics, logs and alerts', 'Tune performance under real production load'],
    nice: ['AWS', 'Terraform'] },
  { re: /front|react|vue|angular|\bweb\b|\bui developer/i, skills: ['React', 'TypeScript', 'JavaScript', 'HTML', 'CSS', 'Next.js', 'Redux', 'Jest'], domains: ['SaaS', 'E-commerce'],
    duties: ['Build responsive, accessible user interfaces in React and TypeScript', 'Turn designs into reusable, well-tested components', 'Integrate REST / GraphQL APIs with the backend team', 'Keep page performance, accessibility and code quality high'],
    nice: ['Vue', 'GraphQL', 'Storybook', 'Tailwind CSS'] },
  { re: /full[- ]?stack/i, skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'REST APIs', 'Docker'], domains: ['SaaS', 'E-commerce'],
    duties: ['Build features end to end, from database to UI', 'Design APIs and the screens that use them', 'Write automated tests across the stack', 'Deploy, monitor and improve what you ship'],
    nice: ['Next.js', 'AWS', 'GraphQL'] },
  { re: /flutter|mobile|ios|android|react native/i, skills: ['Flutter', 'Dart', 'Kotlin', 'Swift', 'REST APIs', 'Firebase'], domains: ['E-commerce', 'Fintech'],
    duties: ['Build and ship mobile app features on iOS and Android', 'Keep the app fast, stable and well tested', 'Work with designers on smooth mobile UX', 'Publish releases to the App Store and Google Play'],
    nice: ['Bloc', 'CI/CD', 'GraphQL'] },
  { re: /devops|sre|cloud|platform engineer/i, skills: ['AWS', 'Kubernetes', 'Docker', 'Terraform', 'CI/CD', 'Linux', 'Prometheus'], domains: ['SaaS', 'Fintech'],
    duties: ['Build and run cloud infrastructure as code', 'Own CI/CD pipelines and release automation', 'Set up monitoring, alerting and incident response', 'Improve security, cost and reliability of the platform'],
    nice: ['Helm', 'Grafana', 'GCP'] },
  { re: /data (engineer|scientist|analyst)|\bbi\b|machine learning|\bml\b|\bai\b/i, skills: ['Python', 'SQL', 'Spark', 'Airflow', 'Pandas', 'Power BI'], domains: ['Fintech', 'E-commerce'],
    duties: ['Build and maintain reliable data pipelines', 'Model data for analytics and reporting', 'Turn business questions into dashboards and insights', 'Keep data quality, lineage and documentation up to date'],
    nice: ['dbt', 'BigQuery', 'Kafka'] },
  { re: /\bqa\b|test|quality/i, skills: ['Selenium', 'Jira', 'Postman', 'Cypress', 'SQL', 'API testing'], domains: ['SaaS', 'E-commerce'],
    duties: ['Plan and run manual and automated tests', 'Report and track defects clearly', 'Improve test coverage and release quality', 'Build and maintain automated regression suites'],
    nice: ['Playwright', 'JMeter', 'CI/CD'] },
  { re: /design(er)?|\bux\b|\bui\b/i, skills: ['Figma', 'UX research', 'Prototyping', 'Design systems', 'User flows'], domains: ['SaaS', 'E-commerce'],
    duties: ['Design user flows, wireframes and high-fidelity UI in Figma', 'Run user research and usability tests', 'Grow and maintain the design system', 'Work closely with product and engineering through delivery'],
    nice: ['Motion design', 'HTML / CSS'] },
  { re: /market|growth|seo|content/i, skills: ['SEO', 'Google Ads', 'Facebook Ads', 'Google Analytics', 'Content marketing', 'Email marketing'], domains: ['E-commerce', 'SaaS'],
    duties: ['Plan and run acquisition campaigns', 'Track funnel metrics and report results', 'Run experiments to improve conversion', 'Work with sales and product on positioning and messaging'],
    nice: ['HubSpot', 'Looker Studio', 'Marketing automation'] },
  { re: /backend|back-end|back end|\bapi\b|server/i, skills: ['Node.js', 'Java', 'Python', 'PostgreSQL', 'REST APIs', 'Docker'], domains: ['SaaS', 'Fintech'],
    duties: ['Design and build reliable APIs and services', 'Model data and keep queries fast', 'Monitor, debug and improve production systems'],
    nice: ['Kafka', 'Redis', 'AWS'] },
];

/** Business domains named in a title win over the role's usual ones. */
const DOMAIN_WORDS: Array<[RegExp, string]> = [
  [/fintech|bank|payment/i, 'Fintech'], [/e-?commerce|retail/i, 'E-commerce'], [/health|medical/i, 'Healthcare'],
  [/logistic|supply chain/i, 'Logistics'], [/edtech|education/i, 'Education'], [/robot/i, 'Robotics'], [/saas/i, 'SaaS'],
];

/** Extra duties and requirements by seniority, so a Senior draft reads differently from a Junior one. */
const LEVEL_DUTIES: Record<'entry' | 'mid' | 'senior' | 'lead', string[]> = {
  entry: ['Deliver well-scoped tasks with guidance from senior teammates', 'Learn the codebase, tools and team practices quickly'],
  mid: ['Deliver features end to end with little supervision', 'Review teammates\' work and share what you learn'],
  senior: ['Own the design of complex features and make sound technical trade-offs', 'Review code and mentor junior and middle teammates', 'Work with product and stakeholders to shape requirements'],
  lead: ['Set the technical direction and quality bar for the team', 'Lead, mentor and grow the team', 'Plan and estimate work with product and delivery managers'],
};
const LEVEL_MUST: Record<'entry' | 'mid' | 'senior' | 'lead', (core: string) => string[]> = {
  entry: (core) => [`Good fundamentals in ${core}`, 'Eager to learn and take feedback'],
  mid: (core) => [`Hands-on experience shipping production work with ${core}`],
  senior: (core) => [`Deep, hands-on expertise in ${core}`, 'Proven track record designing and shipping production systems', 'Able to mentor others and lead technical discussions'],
  lead: (core) => [`Expert-level ${core} and system design`, 'Experience leading a team and owning delivery', 'Strong stakeholder management'],
};
const tierOf = (level: string | undefined, title: string): keyof typeof LEVEL_DUTIES => {
  const x = `${level ?? ''} ${title}`.toLowerCase();
  if (/\b(lead|manager|head|director|principal|architect)\b/.test(x)) return 'lead';
  if (/\b(senior|sr)\b/.test(x)) return 'senior';
  if (/\b(intern|fresher|junior|jr)\b/.test(x)) return 'entry';
  return 'mid';
};

const YEARS_FOR = { intern: 0, fresher: 0, junior: 1, middle: 3, mid: 3, senior: 5, lead: 7, manager: 7, principal: 8, architect: 8, director: 10 } as const;

/** "Create with AI" from a job title alone: a first draft of the JD's structured fields for HR to review. */
export function generateJdFromTitle(title: string, seniority?: string): JdInput {
  const t = title.trim();
  // A level named in the title wins over the form's current seniority.
  const level = Object.keys(YEARS_FOR).find((k) => new RegExp(`\\b${k}\\b`, 'i').test(t)) ?? seniority;
  const years = level ? YEARS_FOR[level.toLowerCase() as keyof typeof YEARS_FOR] as number | undefined : undefined;
  const profile = ROLE_PROFILES.find((p) => p.re.test(t));
  const role = ROLE_STACKS.find(([words]) => words.some((w) => t.toLowerCase().includes(w)));
  const skills = [...new Set([...extractSkills(t), ...(profile?.skills ?? role?.[1] ?? [])])];
  const named = DOMAIN_WORDS.filter(([re]) => re.test(t)).map(([, d]) => d);
  const domains = named.length ? named : profile?.domains ?? [];
  const tier = tierOf(level, t);
  const duties = profile?.duties ?? ['Deliver the core work of the role to a high standard', 'Work closely with the team and stakeholders', 'Share knowledge and improve how the team works'];
  const role0 = t.replace(/^(senior|sr\.?|junior|jr\.?|lead|middle|mid|principal|intern|fresher)\s+/i, '');
  const core = skills.length ? list(skills.slice(0, 3)) : `the ${role0} role`;
  return {
    title: t,
    domains,
    skills,
    body: '',
    summary: `We are looking for a ${t} to join our ${domains[0] ? `${domains[0]} ` : ''}team. You will ${duties[0].charAt(0).toLowerCase()}${duties[0].slice(1)}${tier === 'senior' || tier === 'lead' ? ', own key technical decisions' : ''} and help the product grow.`,
    responsibilities: [...duties, ...LEVEL_DUTIES[tier]],
    dailyTasks: ['Join the daily stand-up and plan the day', 'Work on assigned tasks and review teammates\' work', 'Update progress in the team tracker'],
    mustHave: [
      ...(years ? [`${years}+ years of experience as a ${role0}`] : []),
      ...LEVEL_MUST[tier](core),
      ...(skills.length > 3 ? [`Working knowledge of ${list(skills.slice(3, 6))}`] : []),
      'Clear written and spoken communication',
    ],
    niceToHave: [
      ...(profile?.nice.length ? [`Experience with ${list(profile.nice)}`] : skills.length > 6 ? [`Experience with ${list(skills.slice(6, 9))}`] : []),
      ...(domains.length ? [`Background in ${list(domains)} products`] : []),
    ],
    ...(level ? { seniority: level.charAt(0).toUpperCase() + level.slice(1).toLowerCase() } : {}),
    ...(years !== undefined ? { minYears: years } : {}),
    education: 'bachelor',
  };
}

const tidy = (xs: string[] | undefined): string[] => {
  const seen = new Set<string>();
  return (xs ?? [])
    .map((l) => sentenceCase(l.replace(BULLET, '').replace(/\s+/g, ' ').trim().replace(/[.;,]+$/, '')))
    .filter((l) => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()));
};
const EDU_TEXT = { college: 'College diploma', bachelor: "Bachelor's degree", master: "Master's degree", phd: 'PhD' } as const;

/**
 * "Rewrite to standard": the JD laid out in the company's standard sections, as plain text the user
 * can review and edit before anything goes into the form. `extractJd` reads this layout back as-is.
 */
export function rewriteJdStandard(x: JdInput): string {
  const meta = [
    x.seniority,
    x.workingModel,
    x.minYears !== undefined && `${x.minYears}+ years of experience`,
    x.english && `${x.english} English`,
  ].filter(Boolean).join(' · ');
  const summary = x.summary?.trim().replace(/([^.!])$/, '$1.');
  const duties = tidy([...(x.responsibilities ?? []), ...(x.dailyTasks ?? [])]);
  const must = tidy(x.mustHave);
  const nice = tidy(x.niceToHave);
  const certs = tidy(x.certifications);
  const edu = x.education && x.education !== 'any' && `${EDU_TEXT[x.education]}${x.major ? ` in ${x.major}` : ''}`;
  const block = (head: string, items: string[]) => (items.length ? [`${head}:`, ...items.map((i) => `- ${i}`)].join('\n') : '');
  return [
    x.title.trim(),
    meta,
    summary,
    block('Responsibilities', duties),
    block('Requirements (must-have)', must),
    block('Nice to have', nice),
    [x.skills.length && `Tech stack: ${x.skills.join(', ')}`, x.domains.length && `Domain: ${x.domains.join(', ')}`, edu && `Education: ${edu}`].filter(Boolean).join('\n'),
    block('Certifications', certs),
    x.aboutTeam?.trim() ? `About the team:\n${x.aboutTeam.trim()}` : '',
  ].filter(Boolean).join('\n\n');
}
