import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildSeed } from '../../data/seed';
import { companyOf, DEFAULT_BRAND_COLOR } from '../../domain/company';
import { AppRoutes } from '../../routes';
import { useStore } from '../../store/store';

const at = (url: string) => render(<MemoryRouter initialEntries={[url]}><AppRoutes /></MemoryRouter>);
const careers = () => companyOf(useStore.getState()).careers;
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
const file = (name: string, type: string, bytes: number) => new File([new Uint8Array(bytes)], name, { type });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  const seed = buildSeed();
  useStore.setState({ ...seed, company: undefined, ui: { ...seed.ui, lang: 'en', actingAs: undefined } });
});

describe('Company settings > Careers page branding', () => {
  it('shows the InApps defaults and a live preview', () => {
    at('/settings');
    expect(screen.getByLabelText('Display name')).toHaveValue('InApps');
    expect(screen.getByLabelText('Hex code')).toHaveValue(DEFAULT_BRAND_COLOR);
    const preview = screen.getByTestId('careers-preview');
    expect(preview).toHaveTextContent('InApps Tuyển dụng');
    expect(preview).toHaveTextContent('Kiến tạo sản phẩm. Phát triển sự nghiệp.');
    expect(screen.getByTestId('careers-contrast')).toHaveTextContent('Button text: white');
  });

  it('saves display name, colour and per-language copy; the preview follows the form', () => {
    at('/settings');
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: '  InCard ' } });
    fireEvent.change(screen.getByLabelText('Hex code'), { target: { value: '#0EA5E9' } });
    fireEvent.change(screen.getByLabelText('Headline (VI)'), { target: { value: 'Cùng InCard làm thẻ' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Copy language' })).getByRole('button', { name: 'en' }));
    fireEvent.change(screen.getByLabelText('Headline (EN)'), { target: { value: 'Build cards with InCard' } });
    const preview = screen.getByTestId('careers-preview');
    expect(preview).toHaveTextContent('InCard Careers');
    expect(preview).toHaveTextContent('Build cards with InCard');
    expect(preview.style.getPropertyValue('--c-primary')).toBe('14 165 233');
    save();
    expect(careers()).toMatchObject({
      displayName: 'InCard', brandColor: '#0ea5e9',
      headline: { vi: 'Cùng InCard làm thẻ', en: 'Build cards with InCard' }, subtitle: { vi: '', en: '' },
    });
  });

  it('does not write careers branding when only other fields change', () => {
    at('/settings');
    fireEvent.change(screen.getByLabelText('Company name'), { target: { value: 'InApps Tech' } });
    save();
    expect(useStore.getState().company?.careers).toBeUndefined();
  });

  it('rejects an empty display name and an invalid colour', () => {
    at('/settings');
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: ' ' } });
    save();
    expect(screen.getByText('Enter a display name')).toBeInTheDocument();
    expect(useStore.getState().company?.careers).toBeUndefined();
    fireEvent.change(screen.getByLabelText('Hex code'), { target: { value: '#12' } });
    expect(screen.getByText('Enter a hex colour, e.g. #d03f17')).toBeInTheDocument();
  });

  it('warns when the colour is hard to read', () => {
    at('/settings');
    fireEvent.change(screen.getByLabelText('Hex code'), { target: { value: '#fde047' } });
    expect(screen.getByTestId('careers-contrast')).toHaveTextContent('Button text: dark');
    expect(screen.getByTestId('careers-link-contrast')).toHaveTextContent(/Links in this colour read at/);
  });

  it('uploads a logo and banner, rejects wrong types and oversize files, and removes them', async () => {
    at('/settings');
    fireEvent.change(screen.getByTestId('careers-logo-input'), { target: { files: [file('logo.gif', 'image/gif', 10)] } });
    expect(await screen.findByText('Use a PNG, JPG, SVG or WebP image')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('careers-logo-input'), { target: { files: [file('logo.png', 'image/png', 301 * 1024)] } });
    expect(await screen.findByText('The logo must be 300 KB or smaller')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('careers-banner-input'), { target: { files: [file('hero.jpg', 'image/jpeg', 1.6 * 1024 * 1024)] } });
    expect(await screen.findByText('The banner must be 1.5 MB or smaller')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('careers-logo-input'), { target: { files: [file('logo.png', 'image/png', 100)] } });
    await waitFor(() => expect(within(screen.getByTestId('careers-preview')).getByTestId('careers-logo-img')).toBeInTheDocument());
    fireEvent.change(screen.getByTestId('careers-banner-input'), { target: { files: [file('hero.webp', 'image/webp', 100)] } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Hero banner' })).toBeInTheDocument());
    save();
    expect(careers().logoDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(careers().bannerDataUrl).toMatch(/^data:image\/webp;base64,/);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Careers logo' }));
    save();
    expect(careers().logoDataUrl).toBeUndefined();
    expect(careers().bannerDataUrl).toMatch(/^data:image\/webp;base64,/);
  });

  it('reset to default brings back the InApps branding after saving', () => {
    useStore.getState().updateCompany({
      careers: { displayName: 'InCard', brandColor: '#0ea5e9', logoDataUrl: 'data:image/png;base64,AAA', headline: { vi: 'X', en: 'Y' }, subtitle: { vi: 'Z', en: '' } },
    });
    at('/settings');
    expect(screen.getByLabelText('Display name')).toHaveValue('InCard');
    fireEvent.click(screen.getByRole('button', { name: /Reset to default/ }));
    expect(screen.getByLabelText('Display name')).toHaveValue('InApps');
    expect(careers().displayName).toBe('InCard');
    save();
    expect(careers()).toEqual({ displayName: 'InApps', brandColor: DEFAULT_BRAND_COLOR, headline: { vi: '', en: '' }, subtitle: { vi: '', en: '' } });
  });
});
