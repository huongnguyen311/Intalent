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

describe('InterviewDialog stage move', () => {
  const pick = (stage: string) => useStore.getState().applications.find((a) => a.stage === stage && !a.handoff)!;

  it('offers to move a card that is before the interview stage, ticked by default', () => {
    signInAs('u-admin');
    const app = pick('new');
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    const box = screen.getByRole('checkbox', { name: 'Move candidate to 1st Interview' }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
    expect(useStore.getState().applications.find((a) => a.id === app.id)!.stage).toBe('interview');
    signInAs(undefined);
  });

  it('unticked, the interview is scheduled and the stage stays', () => {
    signInAs('u-admin');
    const app = pick('screening');
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Move candidate to 1st Interview' }));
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
