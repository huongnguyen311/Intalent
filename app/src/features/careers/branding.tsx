import type { CSSProperties } from 'react';
import { BrandMark } from '../../components/BrandMark';
import { brandCssVars, hexToRgb, normalizeHex, onBrand } from '../../domain/brandColor';
import { companyOf, DEFAULT_BRAND_COLOR, type CareersBranding } from '../../domain/company';
import { isFixtureMode } from '../../data/fixtureMockup';
import { useStore } from '../../store/store';

/**
 * Scoped brand colour for a careers subtree: CSS variables + data-on-brand, set on the element itself so the staff
 * app keeps its own colour. The default colour sets nothing (the tokens.css values stay exactly as they are).
 */
export function brandScope(color: string): { style?: CSSProperties; 'data-on-brand'?: 'dark' | 'light' } {
  const hex = normalizeHex(color);
  if (!hex || hex === DEFAULT_BRAND_COLOR) return {};
  return { style: brandCssVars(hex) as CSSProperties, 'data-on-brand': onBrand(hexToRgb(hex)!) };
}

/**
 * Careers branding from Company settings. `fixture` (?fixture=mockup) keeps the original InTalent look, copy and
 * colour for the production pixel diff, whatever is saved.
 */
export function useCareersBrand(): { fixture: boolean; careers: CareersBranding; logoText: string } {
  const stored = useStore((s) => s.company);
  const company = companyOf({ company: stored });
  return { fixture: isFixtureMode(), careers: company.careers, logoText: company.logoText };
}

/** The employer named in careers / portal copy: the careers display name ("InApps"); the fixture keeps InTalent. */
export function useEmployerName(): string {
  const { fixture, careers } = useCareersBrand();
  return fixture ? 'InTalent' : careers.displayName;
}

/** Uploaded logo, else the company's letters on the brand gradient; the fixture keeps the InTalent mark. */
export function CareersLogo({ careers, logoText, fixture, size = 'h-8' }: {
  careers: Pick<CareersBranding, 'logoDataUrl'>; logoText: string; fixture?: boolean; size?: 'h-8' | 'h-7' | 'h-6';
}) {
  if (fixture) return <BrandMark className={size} />;
  if (careers.logoDataUrl) {
    return <img src={careers.logoDataUrl} alt="" aria-hidden="true" data-testid="careers-logo-img" className={`${size} w-auto max-w-[8rem] object-contain shrink-0`} />;
  }
  const box = size === 'h-8' ? 'size-8 text-xs' : size === 'h-7' ? 'size-7 text-[11px]' : 'size-6 text-[10px]';
  return (
    <span aria-hidden="true" data-testid="careers-logo-text" className={`${box} shrink-0 rounded-lg careers-gradient text-white font-bold flex items-center justify-center`}>
      {logoText}
    </span>
  );
}
