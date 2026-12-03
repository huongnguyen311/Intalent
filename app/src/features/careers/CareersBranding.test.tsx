import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildSeed } from '../../data/seed';
import { companyOf, DEFAULT_COMPANY, type CareersBranding } from '../../domain/company';
import { AppRoutes } from '../../routes';
import { useStore } from '../../store/store';

const at = (url: string) => render(<MemoryRouter initialEntries={[url]}><AppRoutes /></MemoryRouter>);
const brandAs = (patch: Partial<CareersBranding>) =>
  useStore.setState((s) => ({ company: { ...DEFAULT_COMPANY, careers: { ...companyOf(s).careers, ...patch } } }));
const header = () => screen.getByRole('banner');

beforeEach(() => {
  sessionStorage.clear();
  const seed = buildSeed();
  useStore.setState({ ...seed, company: undefined, ui: { ...seed.ui, careersLang: 'vi' } });
});
afterEach(() => window.history.replaceState({}, '', '/'));

describe('careers site branding (Company settings > Careers page)', () => {
  it('defaults to "InApps Tuyển dụng" in the header, footer and tab title, with the logo letters', () => {
    at('/careers');
    expect(header()).toHaveTextContent('InApps Tuyển dụng');
    expect(header()).not.toHaveTextContent('InTalent');
    expect(screen.getByRole('contentinfo')).toHaveTextContent('InApps Tuyển dụng');
    expect(screen.getAllByTestId('careers-logo-text')[0]).toHaveTextContent('IA');
    expect(document.title).toBe('InApps Tuyển dụng');
    // Default colour: nothing is overridden, the tokens.css orange stays.
    expect(screen.getByTestId('careers-root').getAttribute('style')).toBeNull();
    expect(screen.getByTestId('careers-banner')).toHaveAttribute('src', '/assets/images/careers-hero.jpg');
  });

  it('English shows "InApps Careers"', () => {
    useStore.setState((s) => ({ ui: { ...s.ui, careersLang: 'en' } }));
    at('/careers');
    expect(header()).toHaveTextContent('InApps Careers');
  });

  it('a new display name, logo, headline, subtitle and banner show on the careers site', () => {
    brandAs({
      displayName: 'InCard', logoDataUrl: 'data:image/png;base64,AAA', bannerDataUrl: 'data:image/png;base64,BBB',
      headline: { vi: 'Cùng InCard làm thẻ thông minh', en: 'Build smart cards with InCard' }, subtitle: { vi: 'Ứng tuyển ngay hôm nay', en: '' },
    });
    at('/careers');
    expect(header()).toHaveTextContent('InCard Tuyển dụng');
    expect(screen.getAllByTestId('careers-logo-img')[0]).toHaveAttribute('src', 'data:image/png;base64,AAA');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cùng InCard làm thẻ thông minh');
    expect(screen.getByText('Ứng tuyển ngay hôm nay')).toBeInTheDocument();
    expect(screen.getByTestId('careers-banner')).toHaveAttribute('src', 'data:image/png;base64,BBB');
  });

  it('an empty headline in one language falls back to the built-in copy', () => {
    brandAs({ headline: { vi: 'Tiêu đề riêng', en: '' } });
    useStore.setState((s) => ({ ui: { ...s.ui, careersLang: 'en' } }));
    at('/careers');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Build great products. Grow your career.');
  });

  it('the brand colour is scoped to the careers root (and the portal login), not the staff layout', () => {
    brandAs({ brandColor: '#0ea5e9' });
    const careers = at('/careers');
    const root = screen.getByTestId('careers-root');
    expect(root.style.getPropertyValue('--c-primary')).toBe('14 165 233');
    expect(root.style.getPropertyValue('--c-primary-hover')).not.toBe('');
    expect(root.style.getPropertyValue('--c-primary-ink')).not.toBe('');
    expect(document.documentElement.style.getPropertyValue('--c-primary')).toBe('');
    careers.unmount();

    const login = at('/careers/login');
    expect(screen.getByTestId('careers-root').style.getPropertyValue('--c-primary')).toBe('14 165 233');
    login.unmount();

    at('/jobs');
    expect(screen.queryByTestId('careers-root')).toBeNull();
    expect(document.querySelector('[style*="--c-primary"]')).toBeNull();
  });

  it('a light brand colour switches button text to dark', () => {
    brandAs({ brandColor: '#fde047' });
    at('/careers');
    expect(screen.getByTestId('careers-root')).toHaveAttribute('data-on-brand', 'dark');
  });

  it('?fixture=mockup keeps the original InTalent brand, hero and colour whatever is saved', () => {
    brandAs({ displayName: 'InCard', brandColor: '#0ea5e9', headline: { vi: 'Tiêu đề riêng', en: 'Own headline' }, bannerDataUrl: 'data:image/png;base64,BBB' });
    window.history.replaceState({}, '', '/careers?fixture=mockup');
    at('/careers?fixture=mockup');
    expect(header()).toHaveTextContent('InTalent Tuyển dụng');
    expect(screen.getByRole('contentinfo')).toHaveTextContent('InTalent Tuyển dụng');
    expect(screen.queryByTestId('careers-logo-text')).toBeNull();
    expect(screen.getByTestId('careers-root').getAttribute('style')).toBeNull();
    expect(screen.getByTestId('careers-root')).not.toHaveAttribute('data-on-brand');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Kiến tạo sản phẩm. Phát triển sự nghiệp.');
    expect(screen.getByTestId('careers-banner')).toHaveAttribute('src', '/assets/images/careers-hero.jpg');
  });
});
