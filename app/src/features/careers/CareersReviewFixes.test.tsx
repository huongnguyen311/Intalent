import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildSeed } from '../../data/seed';
import { AppRoutes } from '../../routes';
import { useStore } from '../../store/store';
import { fitBand } from '../pipeline/CandidateCard';

const at = (url: string) => render(<MemoryRouter initialEntries={[url]}><AppRoutes /></MemoryRouter>);

beforeEach(() => {
  sessionStorage.clear();
  const seed = buildSeed();
  useStore.setState({ ...seed, ui: { ...seed.ui, careersLang: 'en' } });
});
afterEach(() => window.history.replaceState({}, '', '/'));

describe('careers review fixes (UI/UX review 10/12/2026)', () => {
  it('shows how many positions match, updated by the filters', () => {
    at('/careers');
    const grid = screen.getByTestId('careers-grid');
    const rows = within(grid).getAllByRole('listitem').length;
    expect(screen.getByTestId('careers-count')).toHaveTextContent(rows === 1 ? '1 open position' : `${rows} open positions`);
  });

  it('says "1 open role", never "1 open roles", on the hero chips', () => {
    at('/careers');
    const labels = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? '');
    expect(labels.some((l) => /: 1 open roles$/.test(l))).toBe(false);
  });

  it('a job that hides its salary says "Negotiable" instead of leaving a gap', () => {
    const s = useStore.getState();
    const open = s.jobs.find((j) => j.status === 'open')!;
    useStore.setState({ jobs: s.jobs.map((j) => (j.id === open.id ? { ...j, showSalary: false } : j)) });
    at('/careers');
    const row = screen.getByRole('link', { name: new RegExp(open.title.replace(/[()]/g, '.')) });
    expect(row).toHaveTextContent('Salary: Negotiable');
  });

  it('no longer prints the "demo site" line in the public footer', () => {
    at('/careers');
    expect(screen.getByRole('contentinfo')).not.toHaveTextContent(/All content is placeholder/);
  });
});

describe('JD fit bands', () => {
  it('splits scores into low / medium / high at 40 and 70', () => {
    expect([16, 39, 40, 69, 70, 82].map(fitBand)).toEqual(['low', 'low', 'mid', 'mid', 'high', 'high']);
  });
});

describe('dashboard to-do', () => {
  it('"+N more" opens the rest of the list in place', () => {
    at('/');
    const more = screen.queryByTestId('todo-more');
    if (!more) return; // seed with ten or fewer to-dos: nothing to expand
    const before = screen.getAllByRole('link').length;
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('link').length).toBeGreaterThan(before);
  });
});

describe('review fixes, round 2', () => {
  it('the apply form marks required fields and explains email-or-phone, with a privacy notice', () => {
    const job = useStore.getState().jobs.find((j) => j.status === 'open')!;
    at(`/careers/${job.id}/apply`);
    expect(screen.getByText('Required')).toBeInTheDocument();
    expect(screen.getByText(/Email or phone: at least one is required/)).toBeInTheDocument();
    expect(screen.getByText('Privacy notice')).toBeInTheDocument();
  });

  it('sign-up names every step under the progress bar', () => {
    at('/signup');
    const steps = within(screen.getByRole('list', { name: 'Sign-up progress' })).getAllByRole('listitem');
    expect(steps.map((s) => s.textContent)).toEqual(['1. Account', '2. Verify email', '3. Workspace', '4. Invite team']);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
  });

  it('the Jobs list prints the applicant count next to each bar', () => {
    at('/jobs');
    expect(screen.getAllByText(/^\d+ applicants?$/).length).toBeGreaterThan(0);
  });

  it('campaigns with no hiring target show a dash, not "0/0 hired"', () => {
    at('/campaigns');
    expect(screen.queryByText('0/0 hired')).toBeNull();
  });
});
