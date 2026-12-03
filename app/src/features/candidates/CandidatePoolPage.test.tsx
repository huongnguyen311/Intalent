import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildMockupFixture } from '../../data/fixtureMockup';
import { buildSeed } from '../../data/seed';
import { useStore } from '../../store/store';
import { addedPresetRange, matchingAddedPreset } from '../../domain/filters';
import { CandidatePoolPage } from './CandidatePoolPage';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));
const download = vi.hoisted(() => vi.fn());
vi.mock('../../components/download', () => ({ downloadCsv: download }));

const renderPage = () =>
  render(
    <MemoryRouter>
      <CandidatePoolPage />
    </MemoryRouter>,
  );

beforeEach(() => useStore.setState(buildSeed()));

describe('CandidatePoolPage', () => {
  it('lists 10 candidates per page with a footer', () => {
    renderPage();
    expect(screen.getAllByRole('row')).toHaveLength(11);
    expect(screen.getByText(/candidates$/)).toBeInTheDocument();
  });

  it('renders empty state', () => {
    useStore.setState({ candidates: [] });
    renderPage();
    expect(screen.getByText('No candidates match your filters')).toBeInTheDocument();
  });

  it('masks contacts while PII is locked and unlocks on click', () => {
    renderPage();
    expect(screen.getAllByText('•••••').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByTitle(/^Show contacts on screen/)[0]);
    expect(useStore.getState().ui.piiUnlocked).toBe(true);
  });

  it('search narrows the list', () => {
    renderPage();
    // App mode: a short placeholder that fits the one-line filter bar; the full hint stays as the accessible name.
    expect(screen.getByRole('textbox', { name: /Search by name/ })).toHaveAttribute('placeholder', 'Name, email, phone…');
    fireEvent.change(screen.getByPlaceholderText('Name, email, phone…'), { target: { value: 'zzzz-no-match' } });
    expect(screen.getByText('No candidates match your filters')).toBeInTheDocument();
  });

  it('bulk select shows the Add to Pipeline action', () => {
    renderPage();
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    expect(screen.getByText('1 selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to Pipeline' })).toBeInTheDocument();
  });

  it('row menu opens Add to Pipeline for that candidate only', () => {
    renderPage();
    const { candidates } = useStore.getState();
    const first = candidates.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    fireEvent.click(screen.getByRole('button', { name: `Actions for ${first.name}` }));
    fireEvent.click(screen.getByText('Add to Pipeline'));
    const dialog = screen.getByRole('dialog', { name: 'Add to Pipeline' });
    const items = within(dialog).getAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent(first.name);
  });

  it('bulk bar opens Add to Pipeline with every selected candidate', () => {
    renderPage();
    const boxes = screen.getAllByRole('checkbox');
    fireEvent.click(boxes[1]);
    fireEvent.click(boxes[3]);
    const names = [boxes[1], boxes[3]].map((b) => b.getAttribute('aria-label')!.replace('Select ', ''));
    fireEvent.click(screen.getByRole('button', { name: 'Add to Pipeline' }));
    const dialog = screen.getByRole('dialog', { name: 'Add to Pipeline' });
    const items = within(dialog).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(names);
  });

  it('mockup fixture reports the full 781-candidate pool over 10 rows', () => {
    useStore.setState(buildMockupFixture());
    const { container } = renderPage();
    expect(screen.getAllByRole('row')).toHaveLength(11);
    expect(container.textContent).toContain('Showing 1-10 of 781 candidates');
    expect(screen.getByRole('button', { name: '79' })).toBeInTheDocument();
  });

  describe('drill-down from the pool overview', () => {
    const renderAt = (url: string) =>
      render(
        <MemoryRouter initialEntries={[url]}>
          <CandidatePoolPage />
        </MemoryRouter>,
      );
    const recent = new Date(Date.now() - 5 * 86_400_000).toISOString();
    beforeEach(() => {
      const base = buildSeed().candidates.map((c) => ({ ...c, email: c.email || 'x@x.demo', createdAt: recent, anonymizedAt: undefined }));
      useStore.setState({
        candidates: [
          ...base,
          { ...base[0], id: 'gap-new', name: 'Gap Recent', email: '' },
          { ...base[0], id: 'gap-old', name: 'Gap Old', email: '', createdAt: '2025-01-01T00:00:00.000Z' },
        ],
      });
    });

    it('?gap=email shows only gap candidates and a removable chip', () => {
      renderAt('/candidates?gap=email');
      expect(screen.getAllByRole('row')).toHaveLength(3);
      const chip = screen.getByTestId('pool-gap-chip');
      expect(chip).toHaveTextContent('Missing email');
      fireEvent.click(within(chip).getByRole('button'));
      expect(screen.queryByTestId('pool-gap-chip')).toBeNull();
      expect(screen.getAllByRole('row')).toHaveLength(11);
    });

    it('Clear removes the gap filter', () => {
      renderAt('/candidates?gap=email');
      fireEvent.click(screen.getByText('Clear'));
      expect(screen.queryByTestId('pool-gap-chip')).toBeNull();
      expect(screen.getAllByRole('row')).toHaveLength(11);
    });

    it('unknown gap value is ignored', () => {
      renderAt('/candidates?gap=foo');
      expect(screen.queryByTestId('pool-gap-chip')).toBeNull();
      expect(screen.getAllByRole('row')).toHaveLength(11);
    });

    it('since narrows to the period', () => {
      renderAt('/candidates?gap=email&since=3m');
      expect(screen.getAllByRole('row')).toHaveLength(2);
      expect(screen.getByText('Gap Recent')).toBeInTheDocument();
      expect(screen.getByTestId('pool-gap-chip')).toHaveTextContent('3M');
    });

    it('follows the URL when it changes while mounted (sidebar link back to /candidates)', () => {
      function GoPlain() {
        const nav = useNavigate();
        return <button onClick={() => nav('/candidates')}>go-plain</button>;
      }
      render(
        <MemoryRouter initialEntries={['/candidates?gap=email']}>
          <GoPlain />
          <CandidatePoolPage />
        </MemoryRouter>,
      );
      expect(screen.getByTestId('pool-gap-chip')).toBeInTheDocument();
      fireEvent.click(screen.getByText('go-plain'));
      expect(screen.queryByTestId('pool-gap-chip')).toBeNull();
      expect(screen.getAllByRole('row')).toHaveLength(11);
    });

    it('unknown since value is ignored', () => {
      renderAt('/candidates?gap=email&since=forever');
      expect(screen.getAllByRole('row')).toHaveLength(3);
    });
  });
  describe('added-to-pool column, date range and result count', () => {
    const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).toISOString();
    let search = '';
    function Probe() {
      search = useLocation().search;
      return null;
    }
    const renderAt = (url: string) =>
      render(
        <MemoryRouter initialEntries={[url]}>
          <Probe />
          <CandidatePoolPage />
        </MemoryRouter>,
      );
    beforeEach(() => {
      const base = buildSeed().candidates[0];
      const mk = (id: string, name: string, createdAt: string) => ({ ...base, id, name, createdAt, anonymizedAt: undefined });
      // `meta` (the mockup fixture's 781-row total) must not leak in from the fixture test.
      useStore.setState({
        meta: undefined,
        candidates: [
          mk('oct31', 'Oct Last', at(2026, 10, 31, 23)),
          mk('nov01', 'Nov First', at(2026, 11, 1, 0)),
          mk('nov15', 'Nov Mid', at(2026, 11, 15)),
          mk('nov30', 'Nov Last', at(2026, 11, 30, 23)),
          mk('dec01', 'Dec First', at(2026, 12, 1, 0)),
        ],
      });
    });
    const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getByText(/^(Oct|Nov|Dec) [A-Z]/).textContent);

    it('shows the added date column and the total pool count', () => {
      renderAt('/candidates');
      expect(screen.getByRole('columnheader', { name: /Added/ })).toBeInTheDocument();
      // The app's date format (EN "Nov 15, 2026"), the same as the CV updated column next to it.
      expect(screen.getByTestId('pool-added-nov15')).toHaveTextContent('Nov 15, 2026');
      expect(screen.getByTestId('pool-result-count')).toHaveTextContent('5 candidates in the pool');
    });

    it('01/11-30/11 in the URL lists exactly the profiles added in November, with a matching count', () => {
      renderAt('/candidates?from=2026-11-01&to=2026-11-30');
      expect(names()).toEqual(['Nov Last', 'Nov Mid', 'Nov First']);
      expect(screen.getByTestId('pool-result-count')).toHaveTextContent('3 candidates match');
      // Named after the preset when the range is exactly last month (it is, in December 2026).
      const lastMonth = matchingAddedPreset('2026-11-01', '2026-11-30', new Date()) === 'lastMonth';
      expect(screen.getByTestId('pool-filter-added')).toHaveTextContent(lastMonth ? 'Last month' : 'Nov 1, 2026 – Nov 30, 2026');
    });

    it('custom from/to inputs write the URL, reset the page and Clear removes them', () => {
      renderAt('/candidates?page=2');
      fireEvent.click(within(screen.getByTestId('pool-filter-added')).getByRole('button'));
      fireEvent.change(screen.getByTestId('pool-added-from'), { target: { value: '2026-11-15' } });
      expect(new URLSearchParams(search).get('from')).toBe('2026-11-15');
      expect(new URLSearchParams(search).get('page')).toBeNull();
      expect(screen.getByTestId('pool-result-count')).toHaveTextContent('3 candidates match');
      fireEvent.change(screen.getByTestId('pool-added-to'), { target: { value: '2026-11-15' } });
      expect(screen.getByTestId('pool-result-count')).toHaveTextContent('1 candidate matches');
      fireEvent.click(screen.getByText('Clear'));
      expect(search).toBe('');
      expect(screen.getByTestId('pool-result-count')).toHaveTextContent('5 candidates in the pool');
    });

    it('a preset fills from/to for the current period', () => {
      renderAt('/candidates');
      fireEvent.click(within(screen.getByTestId('pool-filter-added')).getByRole('button'));
      fireEvent.click(screen.getByText('Last month'));
      const p = new URLSearchParams(search);
      expect({ from: p.get('from'), to: p.get('to') }).toEqual(addedPresetRange('lastMonth', new Date()));
      expect(screen.getByTestId('pool-filter-added')).toHaveTextContent('Last month');
    });

    it('exports everything the filters match (date range included), with added day and source', () => {
      download.mockClear();
      renderAt('/candidates');
      expect(screen.queryByTestId('pool-export-filtered')).toBeNull();
      renderAt('/candidates?from=2026-11-01&to=2026-11-30');
      const btn = screen.getByTestId('pool-export-filtered');
      expect(btn).toHaveTextContent('Export CSV (3 matching profiles)');
      fireEvent.click(btn);
      const csv = download.mock.calls[0][1] as string;
      const [head, ...lines] = csv.split('\r\n');
      expect(head).toContain('Added to pool,Source');
      // Contacts stay out while PII is locked, even for the Super Admin.
      expect(head).not.toContain('Email');
      expect(lines.map((l) => l.split(',')[0])).toEqual(['Nov Last', 'Nov Mid', 'Nov First']);
      expect(lines[1]).toContain('2026-11-15');
      // The file is named after the range.
      expect(download.mock.calls[0][0]).toBe('ung-vien_2026-11-01_2026-11-30.csv');
    });

    it('a reversed range in the URL is put in order: label, URL and list agree', () => {
      renderAt('/candidates?from=2026-11-30&to=2026-11-15');
      expect(names()).toEqual(['Nov Last', 'Nov Mid']);
      expect(screen.getByTestId('pool-filter-added')).toHaveTextContent('Nov 15, 2026 – Nov 30, 2026');
      const p = new URLSearchParams(search);
      expect([p.get('from'), p.get('to')]).toEqual(['2026-11-15', '2026-11-30']);
    });

    it('the pager follows the UI language', () => {
      useStore.setState((s) => ({ ui: { ...s.ui, lang: 'vi' } }));
      const { container } = renderAt('/candidates');
      expect(container.textContent).toContain('Hiển thị 1-5 trên 5 ứng viên');
      useStore.setState((s) => ({ ui: { ...s.ui, lang: 'en' } }));
    });

    it('with PII unlocked, the filtered export carries contacts for Super Admin only, not a Recruiter', () => {
      const head = () => (download.mock.calls[0][1] as string).split('\r\n')[0];
      download.mockClear();
      useStore.setState((s) => ({ ui: { ...s.ui, piiUnlocked: true } }));
      const { unmount } = renderAt('/candidates?from=2026-11-15&to=2026-11-15');
      fireEvent.click(screen.getByTestId('pool-export-filtered'));
      expect(head()).toContain('Email,Phone');
      unmount();
      download.mockClear();
      const recruiter = useStore.getState().users.find((u) => u.role === 'Recruiter' && u.status !== 'Inactive')!;
      useStore.setState((s) => ({ ui: { ...s.ui, actingAs: recruiter.id } }));
      renderAt('/candidates?from=2026-11-15&to=2026-11-15');
      fireEvent.click(screen.getByTestId('pool-export-filtered'));
      expect(head()).not.toContain('Email');
      useStore.setState((s) => ({ ui: { ...s.ui, piiUnlocked: false, actingAs: undefined } }));
    });

    it('clicking the Added header toggles newest / oldest and keeps the sort menu in sync', () => {
      renderAt('/candidates');
      expect(names()).toEqual(['Dec First', 'Nov Last', 'Nov Mid', 'Nov First', 'Oct Last']);
      fireEvent.click(screen.getByTestId('pool-sort-added'));
      expect(new URLSearchParams(search).get('sort')).toBe('oldest');
      expect(names()).toEqual(['Oct Last', 'Nov First', 'Nov Mid', 'Nov Last', 'Dec First']);
      expect(screen.getByTestId('pool-sort')).toHaveTextContent('Date added (oldest)');
      fireEvent.click(screen.getByTestId('pool-sort-added'));
      expect(search).toBe('');
      expect(names()[0]).toBe('Dec First');
    });
  });
});
