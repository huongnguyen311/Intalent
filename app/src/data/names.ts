/** Fictional name and vocabulary pools used by the deterministic seed. */

export const LAST_NAMES = [
  'Nguyen', 'Tran', 'Le', 'Pham', 'Hoang', 'Vu', 'Dang', 'Bui', 'Do', 'Ngo',
  'Duong', 'Ly', 'Truong', 'Phan', 'Dinh', 'Ha', 'Trinh', 'Mai', 'Cao', 'Lam',
];

export const MIDDLE_NAMES = [
  'Van', 'Thi', 'Minh', 'Quoc', 'Gia', 'Thanh', 'Hoai', 'Ngoc', 'Duc', 'Bao',
  'Khanh', 'Anh', 'Thu', 'Hong', 'Tuan',
];

export const FIRST_NAMES = [
  'An', 'Binh', 'Chi', 'Dung', 'Giang', 'Hanh', 'Hieu', 'Hung', 'Khoi', 'Lan',
  'Linh', 'Long', 'My', 'Nam', 'Nga', 'Phuc', 'Quan', 'Son', 'Tam', 'Thao',
  'Trang', 'Tu', 'Uyen', 'Vy', 'Yen', 'Dat', 'Hai', 'Kien', 'Loc', 'Nhi',
];

/**
 * Roles an IT-outsourcing company recruits for: delivery engineers first, a small digital-marketing share for the
 * marketing arm. `TITLE_STACKS` gives each one realistic stacks (one variant per line); the seed picks skills from it.
 */
export const TITLE_STACKS: Record<string, string[][]> = {
  'Frontend Developer': [
    ['React', 'TypeScript', 'Next.js', 'JavaScript', 'Tailwind CSS', 'Jest'],
    ['Vue', 'TypeScript', 'Nuxt', 'JavaScript', 'Pinia', 'Vite'],
    ['Angular', 'TypeScript', 'RxJS', 'JavaScript', 'NgRx', 'Jest'],
  ],
  'Backend Developer': [
    ['Node.js', 'NestJS', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker', 'AWS'],
    ['Java', 'Spring Boot', 'MySQL', 'Kafka', 'Docker', 'Kubernetes'],
    ['.NET', 'C#', 'SQL Server', 'Azure', 'Redis', 'Docker'],
    ['Python', 'Django', 'PostgreSQL', 'Celery', 'Docker', 'AWS'],
    ['PHP', 'Laravel', 'MySQL', 'Redis', 'Docker', 'AWS'],
  ],
  'Full-stack Developer': [
    ['React', 'Node.js', 'TypeScript', 'Next.js', 'PostgreSQL', 'Docker', 'AWS'],
    ['Vue', 'PHP', 'Laravel', 'MySQL', 'JavaScript', 'Docker'],
    ['Angular', '.NET', 'C#', 'SQL Server', 'TypeScript', 'Azure'],
  ],
  'Mobile Developer': [
    ['Flutter', 'Dart', 'Firebase', 'REST APIs', 'Bloc', 'Kotlin'],
    ['React Native', 'TypeScript', 'JavaScript', 'Redux', 'Firebase', 'Expo'],
    ['Swift', 'SwiftUI', 'Combine', 'Xcode', 'Firebase'],
    ['Kotlin', 'Jetpack Compose', 'Android SDK', 'Coroutines', 'Firebase'],
  ],
  'Manual QA Engineer': [['Manual Testing', 'Jira', 'Postman', 'SQL', 'TestRail', 'API Testing']],
  'QA Automation Engineer': [
    ['Selenium', 'Java', 'TestNG', 'Jira', 'Postman', 'CI/CD'],
    ['Cypress', 'JavaScript', 'Playwright', 'Jira', 'Postman', 'CI/CD'],
    ['Playwright', 'TypeScript', 'Appium', 'Jira', 'k6', 'CI/CD'],
  ],
  'DevOps Engineer': [
    ['Docker', 'Kubernetes', 'AWS', 'Terraform', 'CI/CD', 'Linux', 'Prometheus'],
    ['Azure', 'Docker', 'Kubernetes', 'Azure DevOps', 'Terraform', 'Linux'],
    ['GCP', 'Docker', 'Kubernetes', 'Helm', 'GitHub Actions', 'Linux'],
  ],
  'Data Engineer': [
    ['Python', 'SQL', 'Apache Spark', 'Airflow', 'AWS', 'PostgreSQL'],
    ['Python', 'SQL', 'BigQuery', 'GCP', 'dbt', 'Airflow'],
  ],
  'Data Analyst': [
    ['SQL', 'Power BI', 'Excel', 'Python', 'BigQuery'],
    ['SQL', 'Tableau', 'Python', 'Looker Studio', 'Excel'],
  ],
  'Business Analyst': [['Jira', 'Confluence', 'User Stories', 'BPMN', 'SQL', 'Figma']],
  'Project Manager': [['Jira', 'Confluence', 'Scrum', 'Risk Management', 'MS Project', 'Kanban']],
  'Scrum Master': [['Scrum', 'Kanban', 'Jira', 'Confluence', 'Agile Coaching']],
  'UI/UX Designer': [['Figma', 'Prototyping', 'User Research', 'Design Systems', 'Adobe XD', 'Wireframing']],
  'Tech Lead': [
    ['React', 'Node.js', 'TypeScript', 'AWS', 'Docker', 'System Design', 'Microservices'],
    ['Java', 'Spring Boot', 'Microservices', 'Kubernetes', 'AWS', 'System Design'],
    ['.NET', 'C#', 'Azure', 'Microservices', 'SQL Server', 'System Design'],
  ],
  'Solution Architect': [
    ['AWS', 'Microservices', 'System Design', 'Kubernetes', 'Java', 'Kafka'],
    ['Azure', 'Microservices', 'System Design', '.NET', 'Kubernetes', 'Terraform'],
  ],
  'Performance Marketer': [['Google Ads', 'Meta Ads', 'GA4', 'Looker Studio', 'TikTok Ads', 'A/B Testing']],
  'Content Marketer': [['SEO', 'Content Writing', 'WordPress', 'GA4', 'Canva', 'HubSpot']],
};

export const TITLES = Object.keys(TITLE_STACKS);

/** Every skill any stack uses, in first-seen order (the CV parser and the base seed draw from it). */
export const SKILLS = [...new Set(Object.values(TITLE_STACKS).flat(2))];

/** Client industries the delivery teams build for. */
export const DOMAINS = ['E-commerce', 'Fintech', 'Healthcare', 'Logistics', 'Education', 'SaaS', 'Real estate', 'Travel'];

export const SENIORITY = ['Intern', 'Junior', 'Middle', 'Senior', 'Lead', 'Principal', 'Architect'];

export const ENGLISH = ['Advanced', 'Intermediate', 'Basic'];

export const TAGS = ['referral', 'remote-ok', 'fast-track', 'onsite-ready', 'japanese-speaking', 'former-intern'];

export const GROUPS = ['Dedicated team bench', 'Japan market (JLPT N3+)', 'Client-facing seniors', 'Marketing arm'];

/** Seeded rejections: the reason group HR must pick (shown translated) plus the free-text detail. */
export const REJECT_REASONS = [
  { code: 'english', note: 'English not sufficient for client calls' },
  { code: 'salary', note: 'Salary above project budget' },
  { code: 'withdrew', note: 'Accepted another offer' },
  { code: 'experience', note: 'Not enough relevant experience' },
] as const;

export const COMMENTS = [
  'Clear English; comfortable leading a call with the client.',
  'Good technical depth; follow up on system design before the client interview.',
  'Salary expectation fits the project budget.',
  'Available within 30 days, in time for the client kick-off.',
  'Solid fundamentals; would grow well in a dedicated team with a senior lead.',
];

export const NOTE_TEXTS = [
  'Met at Vietnam Web Summit; interested in a Tech Lead role on a dedicated team.',
  'Referred by a developer on the PayNest project; wants to hear about mobile openings.',
  'Interested in an onsite opportunity in Singapore or Japan; JLPT N3.',
  'Walk-in at the IT job fair, left a short CV.',
  'Called back after the first screening; asked to be contacted next month.',
  'Freelancer exploring a full-time move to an outsourcing team.',
];
