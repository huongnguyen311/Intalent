import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { SOURCE_CAREERS, SOURCE_ULTRA_UPLOAD } from '../../domain/sources';
import { useStore } from '../../store/store';
import { SourcesDonut } from './SourcesDonut';

const sources = [
  { source: SOURCE_ULTRA_UPLOAD, count: 6, hires: 1 },
  { source: SOURCE_CAREERS, count: 3, hires: 0 },
  { source: 'Tet Hiring 2027', count: 1, hires: 0 },
];
const setLang = (lang: 'en' | 'vi') => useStore.setState((s) => ({ ui: { ...s.ui, lang } }));

describe('SourcesDonut source names', () => {
  beforeEach(() => setLang('en'));

  it('keeps the stored source names in English', () => {
    render(<SourcesDonut sources={sources} />);
    expect(screen.getByText('Ultra Upload')).toBeInTheDocument();
    expect(screen.getByText('Careers page')).toBeInTheDocument();
  });

  it('shows known sources in Vietnamese and campaign names as they are', () => {
    setLang('vi');
    render(<SourcesDonut sources={sources} />);
    expect(screen.getByText('Tải CV hàng loạt')).toBeInTheDocument();
    expect(screen.getByText('Trang tuyển dụng')).toBeInTheDocument();
    expect(screen.getByText('Tet Hiring 2027')).toBeInTheDocument();
    expect(screen.queryByText('Ultra Upload')).toBeNull();
  });
});
