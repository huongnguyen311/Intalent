import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../../data/seed';
import { signInAs } from '../../store/session';
import { useStore } from '../../store/store';
import { InterviewDialog } from './InterviewDialog';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

beforeEach(() => {
  useStore.setState({ ...buildSeed() });
});

describe('InterviewDialog panel', () => {
  it('prefills the panel with the hiring manager and the job interviewers', () => {
    const s = useStore.getState();
    const job = s.jobs.find((j) => j.id === 'job-1')!;
    const extra = s.users.find((u) => u.id !== job.hiringManager && u.status === 'Active' && u.role !== 'Candidate')!;
    useStore.setState({ jobs: s.jobs.map((j) => (j.id === 'job-1' ? { ...j, interviewers: [extra.id, job.hiringManager] } : j)) });
    const app = s.applications.find((a) => a.jobId === 'job-1')!;
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    const hm = s.users.find((u) => u.id === job.hiringManager)!;
    const checked = screen.getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked && c.closest('fieldset'));
    expect(checked.map((c) => c.closest('label')!.textContent)).toEqual(
      s.users.filter((u) => u.id === hm.id || u.id === extra.id).filter((u) => u.status === 'Active' && u.role !== 'Candidate').map((u) => u.name),
    );
    expect(checked).toHaveLength(2);
  });
});

describe('InterviewDialog panel search and date hint', () => {
  it('filters a long staff list by name and keeps the people already picked visible', () => {
    const s = useStore.getState();
    const app = s.applications.find((a) => a.jobId === 'job-1')!;
    const job = s.jobs.find((j) => j.id === 'job-1')!;
    const staff = s.users.filter((u) => u.status === 'Active' && u.role !== 'Candidate');
    expect(staff.length).toBeGreaterThan(6);
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    const hm = s.users.find((u) => u.id === job.hiringManager)!;
    const other = staff.find((u) => u.id !== hm.id && !(job.interviewers ?? []).includes(u.id))!;
    const panelBoxes = () => screen.getAllByRole('checkbox').filter((c) => c.closest('fieldset')).map((c) => c.closest('label')!.textContent);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search people' }), { target: { value: other.name.toUpperCase() } });
    expect(panelBoxes()).toContain(hm.name);
    expect(panelBoxes()).toContain(other.name);
    expect(panelBoxes().length).toBeLessThan(staff.length);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search people' }), { target: { value: 'zzzz-nobody' } });
    expect(panelBoxes()).toContain(hm.name);
    expect(screen.getByText('No one matches')).toBeInTheDocument();
  });

  it('spells out the picked day under the date input', () => {
    const app = useStore.getState().applications.find((a) => a.jobId === 'job-1')!;
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-04' } });
    expect(screen.getByTestId('date-hint')).toHaveTextContent('Fri, Dec 4, 2026');
  });
});

describe('InterviewDialog stage move', () => {
  const pick = (stage: string) => useStore.getState().applications.find((a) => a.stage === stage && !a.handoff)!;

  it('offers to move a card that is before the first round (Assessment), ticked by default', () => {
    signInAs('u-admin');
    const app = pick('new');
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    const box = screen.getByRole('checkbox', { name: 'Move candidate to Assessment' }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
    expect(useStore.getState().applications.find((a) => a.id === app.id)!.stage).toBe('assessment');
    signInAs(undefined);
  });

  it('unticked, the interview is scheduled and the stage stays', () => {
    signInAs('u-admin');
    const app = pick('screening');
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Move candidate to Assessment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
    const after = useStore.getState().applications.find((a) => a.id === app.id)!;
    expect(after.stage).toBe('screening');
    expect(after.interviews?.length).toBe((app.interviews?.length ?? 0) + 1);
    signInAs(undefined);
  });

  it('does not offer the move once the card is at or past the interview stage', () => {
    render(<InterviewDialog open app={pick('interview')} candidateName="A" hasEmail={false} onClose={() => {}} />);
    expect(screen.queryByRole('checkbox', { name: /Move candidate to/ })).toBeNull();
  });
});
