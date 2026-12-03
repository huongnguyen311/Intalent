import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildSeed } from '../../data/seed';
import { useStore } from '../../store/store';
import { CandidateEmails } from './CandidateEmails';

beforeEach(() => {
  useStore.setState({ ...buildSeed(), ui: { ...buildSeed().ui, lang: 'vi' } });
});

describe('CandidateEmails (profile "Email đã gửi")', () => {
  it('lists the emails of every application of the candidate, newest first, with job, sender and auto/manual badge', () => {
    const s = useStore.getState();
    // A candidate with emails on two applications, at least one sent by the system.
    const c = s.candidates.find((x) => new Set(s.emails.filter((e) => e.candidateId === x.id).map((e) => e.applicationId)).size > 1
      && s.emails.some((e) => e.candidateId === x.id && e.auto))!;
    const app = s.applications.find((a) => a.candidateId === c.id)!;
    const manual = s.sendEmail({ candidateId: c.id, applicationId: app.id, subject: 'Hỏi thêm thông tin', body: 'Nội dung thư tay' }, 'u-thu')!;
    render(<CandidateEmails candidateId={c.id} />);
    const section = screen.getByRole('region', { name: 'Email đã gửi' });
    const rows = within(section).getAllByRole('listitem');
    expect(rows).toHaveLength(useStore.getState().emails.filter((e) => e.candidateId === c.id).length);
    // Newest first: the manual email just sent.
    expect(rows[0]).toHaveTextContent('Hỏi thêm thông tin');
    expect(rows[0]).toHaveTextContent('Gửi thủ công');
    expect(rows[0]).toHaveTextContent('Mai Anh Thu');
    expect(rows[0]).toHaveTextContent(s.jobs.find((j) => j.id === app.jobId)!.title);
    expect(within(section).getAllByText('Hệ thống tự gửi').length).toBeGreaterThan(0);
    // The body opens on click.
    expect(screen.queryByText('Nội dung thư tay')).toBeNull();
    fireEvent.click(within(rows[0]).getByRole('button'));
    expect(within(rows[0]).getByRole('button')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(manual.body)).toBeInTheDocument();
  });

  it('says so when nothing was sent', () => {
    const s = useStore.getState();
    const c = s.candidates.find((x) => !s.emails.some((e) => e.candidateId === x.id))!;
    render(<CandidateEmails candidateId={c.id} />);
    expect(screen.getByText('Chưa gửi email nào.')).toBeInTheDocument();
  });
});
