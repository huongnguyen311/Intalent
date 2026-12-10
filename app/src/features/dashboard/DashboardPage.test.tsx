import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '../../routes';
import { jobsInScope } from '../../domain/permissions';
import { signInAs } from '../../store/session';
import { useStore } from '../../store/store';
import { greetingName } from './RecruitmentRow';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );

describe('Login and Dashboard screens', () => {
  it('login submit navigates to the dashboard', () => {
    at('/login');
    fireEvent.change(screen.getByLabelText(/Email Address/), { target: { value: 'admin@company.demo' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'demo1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Log In/ }));
    expect(screen.getByTestId('dashboard-recruitment')).toBeInTheDocument();
  });

  it('google sign-in does not open an account (no real Google sign-in in the demo)', () => {
    at('/login');
    fireEvent.click(screen.getByRole('button', { name: /Sign in with Google/ }));
    expect(screen.getByText(/Google sign-in is not set up in this demo/)).toBeInTheDocument();
    expect(screen.queryByTestId('dashboard-recruitment')).toBeNull();
  });

  it('dashboard defaults to All time and filters by a date-range dropdown with a custom range', () => {
    at('/');
    const range = screen.getByRole('combobox', { name: 'Date range' });
    expect(range).toHaveValue('all');
    expect(screen.getByTestId('dashboard-recruitment')).toBeInTheDocument();
    expect([...range.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['All time', 'Today', 'This week', 'This month', 'Custom…']);
    expect(screen.queryByLabelText('From')).toBeNull();
    fireEvent.change(range, { target: { value: 'custom' } });
    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(screen.getByLabelText('To')).toBeInTheDocument();
    // Only the dashboard recruiters are offered (HR lead, main recruiter, three more), and there is no Create job button.
    const recruiter = screen.getByRole('combobox', { name: 'Recruiter' });
    expect([...recruiter.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['All recruiters', 'Hòa Đặng', 'Tiên Nguyễn', 'Pham Gia Huy', 'Do Khanh Linh', 'Dang Minh Chau']);
    expect(screen.queryByRole('link', { name: /Create job/i })).toBeNull();
  });

  it('a recruiter sees open jobs for their own jobs only, and the card opens the job list', () => {
    const { jobs } = useStore.getState();
    signInAs('u-huy');
    const mine = jobsInScope(useStore.getState().users.find((u) => u.id === 'u-huy'), jobs).filter((j) => j.status === 'open').length;
    expect(mine).toBeLessThan(jobs.filter((j) => j.status === 'open').length);
    at('/');
    const card = screen.getByRole('link', { name: /Open Jobs/i });
    expect(card).toHaveTextContent(String(mine));
    expect(card).toHaveAttribute('href', '/jobs?status=open');
    // Their dashboard is already their own jobs: no recruiter filter, and no job filter either.
    expect(screen.queryByRole('combobox', { name: 'Recruiter' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Job' })).toBeNull();
    signInAs(undefined);
  });

  it('numbers the reject reasons 1, 2, 3… with counts from high to low', () => {
    at('/');
    const items = [...screen.getByTestId('dashboard-reject-reasons').querySelectorAll('li')];
    expect(items.length).toBeGreaterThan(1);
    expect(items.map((li) => li.firstElementChild?.textContent)).toEqual(items.map((_, i) => String(i + 1)));
    const counts = items.map((li) => Number(li.lastElementChild?.textContent));
    expect(counts).toEqual([...counts].sort((x, y) => y - x));
  });

  it('explains how the funnel counts, in the UI language', () => {
    at('/');
    expect(screen.getByTestId('funnel-basis')).toHaveTextContent(/furthest stage each application reached, by date added/);
    act(() => useStore.setState((s) => ({ ui: { ...s.ui, lang: 'vi' } })));
    expect(screen.getByTestId('funnel-basis')).toHaveTextContent('Đếm theo giai đoạn xa nhất mỗi hồ sơ đã đạt, theo ngày thêm hồ sơ');
  });
});

describe('dashboard greeting', () => {
  it('greets the default admin by the full name, not "Super"', () => {
    signInAs(undefined);
    useStore.setState((s) => ({ ui: { ...s.ui, lang: 'en' } }));
    at('/');
    expect(screen.getByRole('heading', { name: /^Good (morning|afternoon|evening), Super Admin$/ })).toBeInTheDocument();
  });

  it('uses the given name for people, the whole name for single words and role labels', () => {
    expect(greetingName('Super Admin', 'Super Admin', 'en')).toBe('Super Admin');
    expect(greetingName('Recruiter', 'Recruiter', 'en')).toBe('Recruiter');
    expect(greetingName('Hiring Manager', 'Recruiter', 'en')).toBe('Hiring Manager');
    expect(greetingName('Madonna', 'Recruiter', 'en')).toBe('Madonna');
    expect(greetingName('Anna Smith', 'Recruiter', 'en')).toBe('Anna');
    expect(greetingName('Pham Gia Huy', 'Recruiter', 'en')).toBe('Huy');
    expect(greetingName('Anna Smith', 'Recruiter', 'vi')).toBe('Smith');
    expect(greetingName(undefined, undefined, 'en')).toBe('');
  });
});

describe('dashboard KPI cards', () => {
  it('have no coloured top strip and a neutral icon tile in the app', () => {
    signInAs(undefined);
    useStore.setState((s) => ({ ui: { ...s.ui, lang: 'en' } }));
    at('/');
    const card = screen.getByTestId('kpi-in-progress');
    expect(card.querySelector('[class*="h-[3px]"]')).toBeNull();
    const icon = card.querySelector('.material-symbols-outlined')!;
    expect(icon.className).toContain('bg-slate-100');
    expect(icon.className).not.toContain('violet');
  });
});
