/** Department guessed from a JD's title (then its domains); the user can always change it. */
const DEPARTMENT_HINTS: Array<[RegExp, string]> = [
  [/\b(marketing|growth|content|seo|brand|social media)\b/, 'Marketing'],
  [/\b(sales|account (executive|manager)|business development|bd)\b/, 'Sales'],
  [/\b(design(er)?|ui|ux|product designer)\b/, 'Design'],
  [/\b(hr|human resources?|recruit(er|ment)?|talent acquisition)\b/, 'Human Resources'],
  [/\b(account(ant|ing)|finance|financial analyst)\b/, 'Finance'],
  [/\b(product (manager|owner)|po|pm)\b/, 'Product'],
  [/\b(developer|engineer(ing)?|architect|devops|qa|tester|programmer|data|mobile|frontend|backend|full[- ]?stack|tech lead|cto)\b/, 'Engineering'],
];

export function guessDepartment(title: string, domains: string[] = []): string {
  const byTitle = DEPARTMENT_HINTS.find(([re]) => re.test(title.toLowerCase()))?.[1];
  return byTitle ?? DEPARTMENT_HINTS.find(([re]) => re.test(domains.join(' ').toLowerCase()))?.[1] ?? '';
}
