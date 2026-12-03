import { describe, expect, it } from 'vitest';
import { brandCssVars, brandReport, contrast, hexToRgb, isValidHex, normalizeHex, onBrand } from './brandColor';
import { companyOf, DEFAULT_BRAND_COLOR, DEFAULT_COMPANY, defaultCareers, imageUploadError, LOGO_MAX_BYTES } from './company';

describe('brand colour helpers', () => {
  it('parses and normalises hex colours', () => {
    expect(hexToRgb('#d03f17')).toEqual([208, 63, 23]);
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(isValidHex('d03f17')).toBe(false);
    expect(isValidHex('#12345')).toBe(false);
  });

  it('the default brand colour is the careers primary (tokens.css 208 63 23) with white text at 4.5:1+', () => {
    expect(hexToRgb(DEFAULT_BRAND_COLOR)!.join(' ')).toBe('208 63 23');
    expect(brandReport(DEFAULT_BRAND_COLOR)).toMatchObject({ textOn: 'light' });
    expect(brandReport(DEFAULT_BRAND_COLOR)!.buttonText).toBeGreaterThanOrEqual(4.5);
  });

  it('picks dark text on a light brand colour and keeps the ink readable on white', () => {
    expect(onBrand(hexToRgb('#fde047')!)).toBe('dark');
    const vars = brandCssVars('#fde047');
    expect(vars['--c-primary']).toBe('253 224 71');
    const ink = vars['--c-primary-ink'].split(' ').map(Number) as [number, number, number];
    expect(contrast(ink, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    expect(brandReport('#fde047')!.onWhite).toBeLessThan(4.5);
  });
});

describe('company careers branding', () => {
  it('older saves get the InApps defaults', () => {
    const c = companyOf({ company: { ...DEFAULT_COMPANY } });
    expect(c.careers).toEqual({ displayName: 'InApps', brandColor: DEFAULT_BRAND_COLOR, headline: { vi: '', en: '' }, subtitle: { vi: '', en: '' } });
    expect(companyOf({ company: undefined }).careers.displayName).toBe('InApps');
  });

  it('a workspace renamed before branding existed shows its company name; reset keeps it', () => {
    expect(companyOf({ company: { ...DEFAULT_COMPANY, name: 'Acme' } }).careers.displayName).toBe('Acme');
    expect(defaultCareers('Acme').displayName).toBe('Acme');
    expect(defaultCareers().displayName).toBe('InApps');
  });

  it('fills missing languages of a partial save', () => {
    const c = companyOf({ company: { ...DEFAULT_COMPANY, careers: { displayName: 'InCard', brandColor: '#0ea5e9', headline: { vi: 'Xin chào' } } as never } });
    expect(c.careers.headline).toEqual({ vi: 'Xin chào', en: '' });
    expect(c.careers.subtitle).toEqual({ vi: '', en: '' });
  });

  it('checks upload type and size', () => {
    expect(imageUploadError({ type: 'image/png', size: 1000 }, LOGO_MAX_BYTES)).toBeNull();
    expect(imageUploadError({ type: 'image/gif', size: 1000 }, LOGO_MAX_BYTES)).toBe('type');
    expect(imageUploadError({ type: 'image/svg+xml', size: LOGO_MAX_BYTES + 1 }, LOGO_MAX_BYTES)).toBe('size');
  });
});
