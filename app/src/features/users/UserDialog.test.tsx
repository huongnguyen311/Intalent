import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../../data/seed';
import { useStore } from '../../store/store';
import { UsersPage } from './UsersPage';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

beforeEach(() => {
  useStore.setState({ ...buildSeed() });
});

describe('New User dialog: Candidate role', () => {
  it('keeps Candidate, last and in its own group after the staff roles', () => {
    render(<MemoryRouter><UsersPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /New User/ }));
    const select = screen.getByLabelText('Role');
    const groups = select.querySelectorAll('optgroup');
    expect([...groups].map((g) => g.label)).toEqual(['Hiring team', 'Candidate']);
    expect(within(groups[0] as HTMLElement).queryByRole('option', { name: 'Candidate' })).toBeNull();
    const options = [...select.querySelectorAll('option')].map((o) => o.value);
    expect(options[options.length - 1]).toBe('Candidate');
  });

  it('explains how candidates sign in only when Candidate is picked', () => {
    render(<MemoryRouter><UsersPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /New User/ }));
    expect(screen.queryByTestId('candidate-role-hint')).toBeNull();
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Candidate' } });
    const hint = screen.getByTestId('candidate-role-hint');
    expect(hint).toHaveTextContent(/sign in themselves on the Careers page with a one-time code/);
    expect(hint).toHaveTextContent(/sends them an invite/);
    expect(screen.getByLabelText('Role')).toHaveAttribute('aria-describedby', 'user-role-hint');
  });
});

describe('roles in Vietnamese', () => {
  it('shows role badges, the role filter and the role options in Vietnamese, saving the stored role', () => {
    useStore.setState((s) => ({ ui: { ...s.ui, lang: 'vi' } }));
    render(<MemoryRouter><UsersPage /></MemoryRouter>);
    expect(screen.getAllByText('Chuyên viên tuyển dụng').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Quản trị hệ thống').length).toBeGreaterThan(0);
    expect(screen.queryByText('Recruitment Lead')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Người dùng mới|New User/ }));
    const select = screen.getByLabelText(/Vai trò|Role/) as HTMLSelectElement;
    const recruiter = [...select.querySelectorAll('option')].find((o) => o.value === 'Recruiter')!;
    expect(recruiter.textContent).toBe('Chuyên viên tuyển dụng');
  });
});
