import type { DemoState, Lang } from './types';

/** Workspace / company profile (PRD 3.1 "Company workspace" + "Company settings", entity `tenants`). */
export interface CompanySettings {
  /** Tenant id: every record in this demo belongs to this one workspace. */
  workspaceId: string;
  name: string;
  /** Up to 3 letters shown as the logo until a file is uploaded. */
  logoText: string;
  country: string;
  language: Lang;
  /** IANA zone; interview times and reports default to it. */
  timezone: string;
  /** Public careers URL: /c/<slug>. */
  careersSlug: string;
  /** Careers site branding; absent in older saves (companyOf fills the defaults). */
  careers?: CareersBranding;
}

/** Per-language copy; an empty string means "use the built-in default text". */
export interface LangText { vi: string; en: string }

/** How the public careers site looks: name, logo, colour, hero banner and copy. */
export interface CareersBranding {
  /** Shown as "{displayName} Tuyển dụng" / "{displayName} Careers". */
  displayName: string;
  /** Uploaded logo (data URL); the logoText square is shown without one. */
  logoDataUrl?: string;
  /** Hex brand colour for buttons, links and highlights on the careers site only. */
  brandColor: string;
  /** Uploaded hero image (data URL); the default photo is shown without one. */
  bannerDataUrl?: string;
  headline: LangText;
  subtitle: LangText;
}

/** --c-primary in tokens.css (213 65 23): the AA button shade of the #EF5023 brand orange. */
export const DEFAULT_BRAND_COLOR = '#d54117';
export const DEFAULT_CAREERS_BANNER = '/assets/images/careers-hero.jpg';
export const LOGO_MAX_BYTES = 300 * 1024;
export const BANNER_MAX_BYTES = 1.5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'];

export const DEFAULT_CAREERS: CareersBranding = {
  displayName: 'InApps',
  brandColor: DEFAULT_BRAND_COLOR,
  headline: { vi: '', en: '' },
  subtitle: { vi: '', en: '' },
};

/** Why an upload is rejected, if it is. */
export function imageUploadError(file: { type: string; size: number }, maxBytes: number): 'type' | 'size' | null {
  if (!IMAGE_TYPES.includes(file.type)) return 'type';
  return file.size > maxBytes ? 'size' : null;
}

export const DEFAULT_COMPANY: CompanySettings = {
  workspaceId: 'ws-inapps',
  name: 'InApps Technology',
  logoText: 'IA',
  country: 'VN',
  language: 'vi',
  timezone: 'Asia/Ho_Chi_Minh',
  careersSlug: 'inapps',
};

export const COUNTRIES: [code: string, name: string][] = [
  ['VN', 'Vietnam'], ['SG', 'Singapore'], ['US', 'United States'], ['GB', 'United Kingdom'], ['AU', 'Australia'],
  ['JP', 'Japan'], ['DE', 'Germany'], ['FR', 'France'],
];

export const TIMEZONES = [
  'Asia/Ho_Chi_Minh', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Europe/London', 'Europe/Berlin',
  'America/New_York', 'America/Los_Angeles', 'UTC',
];

export type ResolvedCompany = CompanySettings & { careers: CareersBranding };

/**
 * Older saves have no company yet, or no careers branding. A workspace renamed before branding existed keeps its
 * company name on the careers site; the default InApps workspace shows "InApps".
 */
export function companyOf(state: Pick<DemoState, 'company'>): ResolvedCompany {
  const base = { ...DEFAULT_COMPANY, ...state.company };
  const c: Partial<CareersBranding> = state.company?.careers ?? {};
  const displayName = c.displayName?.trim() || (base.name !== DEFAULT_COMPANY.name ? base.name : DEFAULT_CAREERS.displayName);
  return {
    ...base,
    careers: {
      ...DEFAULT_CAREERS,
      ...c,
      displayName,
      brandColor: c.brandColor || DEFAULT_BRAND_COLOR,
      headline: { ...DEFAULT_CAREERS.headline, ...c.headline },
      subtitle: { ...DEFAULT_CAREERS.subtitle, ...c.subtitle },
    },
  };
}

/** Careers branding back to the defaults (the InApps look); another workspace keeps its company name. */
export const defaultCareers = (companyName: string = DEFAULT_COMPANY.name): CareersBranding => ({
  ...DEFAULT_CAREERS,
  displayName: companyName.trim() && companyName !== DEFAULT_COMPANY.name ? companyName.trim() : DEFAULT_CAREERS.displayName,
  headline: { ...DEFAULT_CAREERS.headline },
  subtitle: { ...DEFAULT_CAREERS.subtitle },
});

/** Lowercase letters, digits and single dashes, 3-40 characters. */
export const isValidSlug = (slug: string): boolean => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length >= 3 && slug.length <= 40;

/** "InApps Technology" -> "inapps-technology". */
export function slugify(name: string): string {
  return name
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
