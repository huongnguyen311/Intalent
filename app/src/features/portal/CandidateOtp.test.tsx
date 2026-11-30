import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../../data/seed';
import { jobsForCandidate } from '../../domain/jobsForYou';
import { AppRoutes } from '../../routes';
import { signInAs } from '../../store/session';
import { useStore } from '../../store/store';

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AppRoutes />
    </MemoryRouter>,
  );

const demoCode = () => /\d{6}/.exec(screen.getByTestId('otp-demo').textContent ?? '')![0];

beforeEach(() => {
  window.localStorage.clear();
  const seed = buildSeed(undefined, Date.parse('2026-11-16T10:00:00Z'));
  useStore.setState({ ...seed, ui: { ...seed.ui, careersLang: 'en' } });
  signInAs(undefined);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('candidate sign-in with a one-time code', () => {
  it('sends a code only for a known profile and signs in once the right code is entered', () => {
    const acct = useStore.getState().users.find((u) => u.candidateId)!;
    renderAt('/careers/login');
    fireEvent.change(screen.getByLabelText('Email or phone number'), { target: { value: acct.email } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(screen.getByText(`We sent a 6-digit code to ${acct.email}.`)).toBeInTheDocument();

    const right = demoCode();
    const wrong = right === '111111' ? '222222' : '111111';
    fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: wrong } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('That code is not right');
    expect(screen.queryByTestId('candidate-portal')).toBeNull();

    fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: right } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByTestId('candidate-portal')).toBeInTheDocument();
  });

  it('does not create a login before the code is verified', () => {
    const c = useStore.getState().candidates.find((x) => x.email && !useStore.getState().users.some((u) => u.candidateId === x.id))!;
    const before = useStore.getState().users.length;
    renderAt('/careers/login');
    fireEvent.change(screen.getByLabelText('Email or phone number'), { target: { value: c.email } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(useStore.getState().users).toHaveLength(before);
    fireEvent.change(screen.getByLabelText('Verification code'), { target: { value: demoCode() } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(useStore.getState().users).toHaveLength(before + 1);
  });

  it('offers a new code only after the resend timer runs out, and can go back to change the email', () => {
    vi.useFakeTimers();
    const acct = useStore.getState().users.find((u) => u.candidateId)!;
    renderAt('/careers/login');
    fireEvent.change(screen.getByLabelText('Email or phone number'), { target: { value: acct.email } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(screen.getByRole('button', { name: 'Resend code in 30s' })).toBeDisabled();
    for (let i = 0; i < 30; i++) act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));
    expect(screen.getByText('A new code is on its way.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend code in 30s' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Use another email or phone' }));
    expect(screen.getByLabelText('Email or phone number')).toHaveValue(acct.email);
  });

  it('the intro lists only what the portal offers', () => {
    renderAt('/careers/login');
    for (const perk of [
      'Track each application, from screening to offer',
      'See your interview schedule',
      'Accept or decline your offer online',
      'Update your CV and contact details',
      'See open jobs that fit your profile',
    ]) expect(screen.getByText(perk)).toBeInTheDocument();
    expect(screen.queryByText(/notification/i)).toBeNull();
  });
});

describe('offer currency in the portal', () => {
  it('shows the offer amount with its currency code (VND)', () => {
    const s = useStore.getState();
    const app = s.applications.find((a) => a.offer?.status === 'sent' && s.users.some((u) => u.candidateId === a.candidateId))!;
    signInAs(s.users.find((u) => u.candidateId === app.candidateId)!.id);
    renderAt('/me');
    expect(app.offer!.currency).toBe('VND');
    expect(screen.getByText(new RegExp(`${new Intl.NumberFormat('vi-VN').format(app.offer!.salary)} VND`))).toBeInTheDocument();
  });
});

describe('Jobs for you', () => {
  it('lists open jobs that match the profile, with match % and a link to the careers page', () => {
    const acct = useStore.getState().users.find((u) => u.candidateId)!;
    const c = useStore.getState().candidates.find((x) => x.id === acct.candidateId)!;
    const expected = jobsForCandidate(c, useStore.getState());
    expect(expected.length).toBeGreaterThan(0);
    signInAs(acct.id);
    renderAt('/me');
    const list = screen.getByTestId('jobs-for-you');
    const first = expected[0];
    expect(within(list).getAllByText(`${first.score}% match`).length).toBeGreaterThan(0);
    expect(within(list).getAllByRole('link', { name: 'View & apply' })[0]).toHaveAttribute('href', `/careers/${first.job.id}`);
  });
});
