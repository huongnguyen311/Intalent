import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../../data/seed';
import { TEMPLATE } from '../../domain/hiring';
import type { Interview } from '../../domain/types';
import { signInAs } from '../../store/session';
import { useStore } from '../../store/store';
import { EmailComposer } from './EmailComposer';
import { sendTemplate } from './emailVars';
import { handoffCsv, handoffPackage } from './handoffPackage';
import { EmailsSection, HandoffSection, OfferSection } from './HiringSections';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

beforeEach(() => {
  useStore.setState({ ...buildSeed() });
  signInAs('u-admin');
});
afterEach(() => signInAs(undefined));

const s = () => useStore.getState();
const ctx = (appId: string) => {
  const app = s().applications.find((a) => a.id === appId)!;
  return { app, candidate: s().candidates.find((c) => c.id === app.candidateId), job: s().jobs.find((j) => j.id === app.jobId)! };
};

describe('interview invitation sent twice', () => {
  /** A screening card with an email, scheduled for a round in the future (`mail`: the invitation was ticked and sent). */
  function scheduled(mail: boolean) {
    const app = s().applications.find((a) => a.stage === 'screening' && !a.handoff && s().candidates.find((c) => c.id === a.candidateId)?.email)!;
    const iv = s().scheduleInterview(app.id, { round: 'Technical', at: '2099-01-10T10:00', durationMin: 60, mode: 'online', place: '', interviewers: ['u-admin'] }, 'u-admin') as Interview;
    if (mail) expect(sendTemplate(TEMPLATE.interview, app.id, 'u-admin', 'en', iv)).toBe(true);
    return { app: ctx(app.id).app, iv };
  }

  it('warns in the composer when the invitation for this round already went out', () => {
    const { app, iv } = scheduled(true);
    render(<EmailComposer open candidateId={app.candidateId} applicationId={app.id} templateId={TEMPLATE.interview} interview={iv} onClose={() => {}} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/already sent on/);
  });

  it('no warning when nothing was sent', () => {
    const { app, iv } = scheduled(false);
    render(<EmailComposer open candidateId={app.candidateId} applicationId={app.id} templateId={TEMPLATE.interview} interview={iv} onClose={() => {}} />);
    expect(screen.queryByText(/already sent on/)).toBeNull();
  });

  it('an invitation ticked by HR is logged as theirs (manual), not as sent by the system', () => {
    const { app, iv } = scheduled(true);
    const mail = s().emails.find((e) => e.interviewId === iv.id)!;
    expect(mail.auto).toBeUndefined();
    expect(mail.by).toBe('u-admin');
    render(<EmailsSection app={app} />);
    const row = screen.getByText(mail.subject).closest('button')!;
    expect(row).toHaveTextContent('Sent manually');
    expect(row).toHaveTextContent('Super Admin');
    expect(row).not.toHaveTextContent('Sent automatically');
  });

  it('labels emails the system sent on its own in the Emails tab', () => {
    const { app, iv } = scheduled(false);
    expect(sendTemplate(TEMPLATE.interview, app.id, 'u-admin', 'en', iv, undefined, { auto: true })).toBe(true);
    render(<EmailsSection app={app} />);
    expect(screen.getAllByText('Sent automatically').length).toBeGreaterThan(0);
  });
});

describe('hand-off', () => {
  const hire = () => s().applications.find((a) => a.stage === 'hired' && !a.handoff && a.offer?.status === 'accepted' && s().jobs.find((j) => j.id === a.jobId)?.status === 'open')!;

  it('is blocked, with the reason shown, until the offer is accepted', () => {
    const id = hire().id;
    useStore.setState({ applications: s().applications.map((a) => (a.id === id ? { ...a, offer: { ...a.offer!, status: 'sent' } } : a)) });
    const c = ctx(id);
    render(<HandoffSection {...c} />);
    expect(screen.getByRole('button', { name: /Hand off/ })).toBeDisabled();
    expect(screen.getByText(/Record the accepted offer first/)).toBeInTheDocument();
    expect(s().handOff(id, 'u-admin')).toBe(false);
  });

  it('opens with an accepted offer and downloads the package as JSON and CSV', () => {
    const c = ctx(hire().id);
    const blobs: Blob[] = [];
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    URL.createObjectURL = ((b: Blob) => { blobs.push(b); return 'blob:x'; }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = () => {};
    try {
      render(<HandoffSection {...c} />);
      fireEvent.click(screen.getByRole('button', { name: /Hand off/ }));
      fireEvent.click(screen.getByRole('button', { name: /Download package/ }));
    } finally {
      URL.createObjectURL = create;
      URL.revokeObjectURL = revoke;
    }
    expect(blobs.map((b) => b.type).sort()).toEqual(['application/json', 'text/csv;charset=utf-8']);
    const p = handoffPackage(c.app, c.candidate, c.job, s().users);
    expect(p).toMatchObject({ target: 'HRM', applicationId: c.app.id, offer: { currency: 'VND', salary: c.app.offer!.salary } });
    const [head, row] = handoffCsv(p).split('\r\n');
    expect(head.split(',')).toEqual(expect.arrayContaining(['fullName', 'email', 'title', 'salary', 'currency', 'startDate']));
    expect(row).toContain(c.job.title);
  });
});

describe('offer answer buttons', () => {
  /** An Offer-stage card with an offer in `status`; `email` false clears the candidate's email. */
  function withOffer(status: 'draft' | 'sent', email = true) {
    const src = s().applications.find((a) => a.offer && !a.handoff && s().candidates.find((c) => c.id === a.candidateId)?.email)!;
    useStore.setState({
      applications: s().applications.map((a) => (a.id === src.id ? { ...a, stage: 'offer', offer: { ...a.offer!, status } } : a)),
      candidates: email ? s().candidates : s().candidates.map((c) => (c.id === src.candidateId ? { ...c, email: '' } : c)),
    });
    return ctx(src.id);
  }

  it('hides Accepted / Declined while the offer is a draft, keeping Send and Edit', () => {
    render(<OfferSection {...withOffer('draft')} />);
    expect(screen.queryByRole('button', { name: /^Accepted$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Declined/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Send offer/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit offer/ })).toBeInTheDocument();
  });

  it('shows them once the offer is sent', () => {
    render(<OfferSection {...withOffer('sent')} />);
    expect(screen.getByRole('button', { name: /Accepted/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Declined/ })).toBeInTheDocument();
  });

  it('still records an answer on a draft when the candidate has no email (offer given in person)', () => {
    render(<OfferSection {...withOffer('draft', false)} />);
    expect(screen.getByRole('button', { name: /Accepted/ })).toBeInTheDocument();
  });
});
