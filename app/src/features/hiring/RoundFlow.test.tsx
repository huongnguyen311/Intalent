import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../../data/seed';
import { TEMPLATE } from '../../domain/hiring';
import { jobStageLabel } from '../../domain/pipelineConfig';
import { INAPPS_PIPELINE, inappsProcess } from '../../domain/rounds';
import { formatDateTime } from '../../i18n/dates';
import type { Application, InterviewInput } from '../../domain/types';
import { signInAs } from '../../store/session';
import { useStore } from '../../store/store';
import { PipelineConfigDrawer } from '../pipeline/PipelineConfigDrawer';
import { InterviewsSection } from './HiringSections';
import { InterviewDialog } from './InterviewDialog';
import { RoundTrail } from './RoundResult';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

const s = () => useStore.getState();
const JOB = 'job-1';

beforeEach(() => {
  useStore.setState({ ...buildSeed() });
  // job-1 runs the InApps process for these tests.
  useStore.setState((st) => ({ jobs: st.jobs.map((j) => (j.id === JOB ? { ...j, ...inappsProcess('vi') } : j)) }));
  signInAs('u-admin');
});
afterEach(() => signInAs(undefined));

const appAt = (stage: Application['stage']) =>
  s().applications.find((a) => a.jobId === JOB && a.stage === stage && !a.handoff && s().candidates.find((c) => c.id === a.candidateId)?.email)!;
const fresh = (id: string) => s().applications.find((a) => a.id === id)!;
const ctx = (id: string) => {
  const app = fresh(id);
  return { app, candidate: s().candidates.find((c) => c.id === app.candidateId), job: s().jobs.find((j) => j.id === app.jobId)! };
};
const HR: InterviewInput = { round: 'Phỏng vấn chuyên môn', stage: 'interview', at: '2099-01-10T10:00', durationMin: 60, mode: 'online', place: '', interviewers: ['u-thu'] };

describe('online interview without a meeting link', () => {
  it('is allowed, with a hint that the email will say the details follow', () => {
    useStore.setState((st) => ({ ui: { ...st.ui, lang: 'vi' } }));
    const app = appAt('screening');
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    const hint = "Chưa có link họp — email sẽ ghi 'chi tiết sẽ thông báo sau'";
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(screen.getByLabelText('Link họp')).toHaveAccessibleDescription(hint);
    fireEvent.change(screen.getByLabelText('Link họp'), { target: { value: 'https://meet.example.com/x' } });
    expect(screen.queryByText(hint)).toBeNull();
    fireEvent.change(screen.getByLabelText('Link họp'), { target: { value: '' } });
    // Still saves without a link.
    fireEvent.click(screen.getByRole('button', { name: 'Lên lịch' }));
    expect(fresh(app.id).interviews!.some((iv) => iv.mode === 'online' && iv.place === '')).toBe(true);
  });
});

describe('round picked from the pipeline', () => {
  it('lists the job interview columns by their names and defaults to the next round', () => {
    const app = appAt('screening');
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    const select = screen.getByRole('combobox', { name: 'Round' }) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(['Assessment', 'Technical Interview', 'Manager Interview', 'Other…']);
    expect(select.value).toBe('assessment');
    expect(screen.getByRole('checkbox', { name: 'Move candidate to Assessment' })).toBeChecked();
    fireEvent.change(select, { target: { value: 'interview' } });
    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
    const after = fresh(app.id);
    expect(after.stage).toBe('interview');
    expect(after.interviews![after.interviews!.length - 1]).toMatchObject({ stage: 'interview', round: 'Technical Interview' });
  });

  it('"Other…" takes a free-text round name without a stage', () => {
    const app = appAt('interview');
    render(<InterviewDialog open app={app} candidateName="A" hasEmail={false} onClose={() => {}} />);
    const select = screen.getByRole('combobox', { name: 'Round' }) as HTMLSelectElement;
    expect(select.value).toBe('interview');
    fireEvent.change(select, { target: { value: 'other' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Round name' }), { target: { value: 'Culture fit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
    const iv = fresh(app.id).interviews!.slice(-1)[0];
    expect(iv.round).toBe('Culture fit');
    expect(iv.stage).toBeUndefined();
  });
});

describe('reschedule', () => {
  it('moves the round, records old → new and emails the candidate with the old time', () => {
    const app = appAt('interview');
    const iv = s().scheduleInterview(app.id, HR, 'u-admin')!;
    render(<InterviewDialog open app={fresh(app.id)} interview={iv} candidateName="A" hasEmail onClose={() => {}} />);
    expect(screen.getByRole('checkbox', { name: 'Email the candidate the new time' })).toBeChecked();
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '15:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save new time' }));
    const after = fresh(app.id).interviews!.find((x) => x.id === iv.id)!;
    expect(after).toMatchObject({ at: '2099-01-10T15:30', rescheduledFrom: '2099-01-10T10:00', status: 'scheduled' });
    expect(s().activities.some((a) => a.type === 'interview_rescheduled' && a.applicationId === app.id)).toBe(true);
    const mail = s().emails.find((e) => e.templateId === TEMPLATE.reschedule && e.applicationId === app.id)!;
    expect(mail).toBeDefined();
    expect(mail.body).toContain('10/01/2099 · 10:00');
    expect(mail.body).toContain('10/01/2099 · 15:30');
  });
});

describe('round result', () => {
  /** A card in Phỏng vấn chuyên môn whose technical round has run and been scored. */
  function scored() {
    const app = appAt('interview');
    const iv = s().scheduleInterview(app.id, HR, 'u-admin')!;
    s().submitScorecard(app.id, iv.id, { scores: { technical: 4, communication: 4, problem: 4, culture: 4 }, recommendation: 'yes' }, 'u-thu');
    render(<InterviewsSection {...ctx(app.id)} />);
    return { app, iv };
  }

  it('Đạt: records the pass, moves to the next column and sends the round-passed email', () => {
    const { app, iv } = scored();
    fireEvent.click(screen.getAllByRole('button', { name: 'Passed' })[0]);
    const dialog = screen.getByRole('dialog', { name: /Passed: Technical Interview/ });
    expect(within(dialog).getByRole('checkbox', { name: 'Move the candidate to Manager Interview' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Email the candidate that they passed this round' })).toBeChecked();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record pass' }));
    const after = fresh(app.id);
    expect(after.interviews!.find((x) => x.id === iv.id)!.result).toMatchObject({ outcome: 'pass', by: 'u-admin' });
    expect(after.stage).toBe('final_interview');
    expect(after.history[after.history.length - 1].stage).toBe('final_interview');
    const mail = s().emails.find((e) => e.templateId === TEMPLATE.roundPassed && e.applicationId === app.id)!;
    // The round just passed and the column after it (not the card's new column and the one after that).
    expect(mail.body).toContain('vượt qua vòng Phỏng vấn chuyên môn');
    expect(mail.body).toContain('Bước tiếp theo: Phỏng vấn quản lý');
    // HR ticked "email the candidate": a manual send by them.
    expect(mail).toMatchObject({ by: 'u-admin' });
    expect(mail.auto).toBeUndefined();
  });

  it('Không đạt: opens the reject flow and records the fail once the rejection is confirmed', () => {
    const { app, iv } = scored();
    fireEvent.click(screen.getAllByRole('button', { name: 'Not passed' })[0]);
    // First the choice: rejecting is the default.
    const choice = screen.getByRole('dialog', { name: /Not passed: Technical Interview/ });
    expect(within(choice).getByRole('radio', { name: /Reject the candidate/ })).toBeChecked();
    fireEvent.click(within(choice).getByRole('button', { name: 'Continue' }));
    const dialog = screen.getByRole('dialog', { name: /Reject/ });
    // Nothing is recorded until the reason is given and the rejection confirmed.
    expect(fresh(app.id).interviews!.find((x) => x.id === iv.id)!.result).toBeUndefined();
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'skills' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Reject/ }));
    const after = fresh(app.id);
    expect(after.stage).toBe('rejected');
    expect(after.rejectedCode).toBe('skills');
    expect(after.interviews!.find((x) => x.id === iv.id)!.result?.outcome).toBe('fail');
  });

  it('Không đạt, keep the candidate: records the fail without moving the card', () => {
    const { app, iv } = scored();
    fireEvent.click(screen.getAllByRole('button', { name: 'Not passed' })[0]);
    const choice = screen.getByRole('dialog', { name: /Not passed: Technical Interview/ });
    fireEvent.click(within(choice).getByRole('radio', { name: /Only record the result, keep the candidate/ }));
    fireEvent.change(within(choice).getByRole('textbox', { name: 'Note' }), { target: { value: 'Backup if the others decline' } });
    fireEvent.click(within(choice).getByRole('button', { name: 'Record Not passed' }));
    const after = fresh(app.id);
    expect(after.stage).toBe('interview');
    expect(after.history).toHaveLength(app.history.length);
    expect(after.interviews!.find((x) => x.id === iv.id)!.result).toMatchObject({ outcome: 'fail', note: 'Backup if the others decline' });
    expect(screen.queryByRole('dialog', { name: /Reject/ })).toBeNull();
  });

  it('rejecting lists the upcoming rounds and cancels them (default on)', () => {
    const { app, iv } = scored();
    const next = s().scheduleInterview(app.id, { ...HR, round: 'Phỏng vấn quản lý', stage: 'final_interview', at: '2099-01-12T14:00' }, 'u-admin', { advance: false })!;
    fireEvent.click(screen.getAllByRole('button', { name: 'Not passed' })[0]);
    fireEvent.click(within(screen.getByRole('dialog', { name: /Not passed/ })).getByRole('button', { name: 'Continue' }));
    const dialog = screen.getByRole('dialog', { name: /Reject/ });
    const box = within(dialog).getByRole('checkbox', { name: 'Cancel 1 upcoming interview(s)' });
    expect(box).toBeChecked();
    expect(within(dialog).getByText(/Manager Interview · .*12\/01\/2099 · 14:00/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'skills' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Reject/ }));
    const after = fresh(app.id);
    expect(after.stage).toBe('rejected');
    expect(after.interviews!.find((x) => x.id === next.id)!.status).toBe('cancelled');
    expect(after.interviews!.find((x) => x.id === iv.id)!.result?.outcome).toBe('fail');
    expect(s().activities.some((a) => a.type === 'interview_cancelled' && a.applicationId === app.id && a.detail === 'Phỏng vấn quản lý cancelled (candidate rejected)')).toBe(true);
  });

  it('rejecting with the box unticked keeps the upcoming rounds', () => {
    const { app } = scored();
    const next = s().scheduleInterview(app.id, { ...HR, round: 'Phỏng vấn quản lý', stage: 'final_interview', at: '2099-01-12T14:00' }, 'u-admin', { advance: false })!;
    fireEvent.click(screen.getAllByRole('button', { name: 'Not passed' })[0]);
    fireEvent.click(within(screen.getByRole('dialog', { name: /Not passed/ })).getByRole('button', { name: 'Continue' }));
    const dialog = screen.getByRole('dialog', { name: /Reject/ });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Cancel 1 upcoming interview(s)' }));
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'skills' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Reject/ }));
    expect(fresh(app.id).interviews!.find((x) => x.id === next.id)!.status).toBe('scheduled');
  });

  it('offers the thank-you email on a done round', () => {
    scored();
    fireEvent.click(screen.getByRole('button', { name: 'Send thank-you email' }));
    expect((screen.getByRole('combobox', { name: 'Template' }) as HTMLSelectElement).value).toBe(TEMPLATE.thanks);
  });
});

describe('change a recorded result', () => {
  /** A card in Phỏng vấn chuyên môn whose technical round was marked Đạt by the Recruiter Huy. */
  function passedByHuy() {
    const app = appAt('interview');
    const iv = s().scheduleInterview(app.id, HR, 'u-admin')!;
    s().submitScorecard(app.id, iv.id, { scores: { technical: 4, communication: 4, problem: 4, culture: 4 }, recommendation: 'yes' }, 'u-thu');
    s().setRoundResult(app.id, iv.id, 'pass', 'u-huy');
    return { app, iv };
  }

  it('shows the result change history under the round (old → new, who, when, reason)', () => {
    const { app, iv } = passedByHuy();
    s().changeRoundResult(app.id, iv.id, 'fail', 'u-admin', 'Reference check failed');
    render(<InterviewsSection {...ctx(app.id)} />);
    const box = screen.getByTestId('round-result-history');
    expect(within(box).getByText(/Result change history \(1\)/)).toBeInTheDocument();
    // Local time, written like the audit log (formatDateTime), not the UTC clock of the stored stamp.
    const at = fresh(app.id).interviews!.find((x) => x.id === iv.id)!.resultHistory!.slice(-1)[0].at;
    expect(within(box).getByText(`Passed → Not passed · Super Admin · ${formatDateTime(at, 'en')}`)).toBeInTheDocument();
    expect(within(box).getByText('Reason: Reference check failed')).toBeInTheDocument();
  });

  it('is offered to the recorder and Leads, not to another Recruiter', () => {
    const { app } = passedByHuy();
    signInAs('u-linh');
    const { unmount } = render(<InterviewsSection {...ctx(app.id)} />);
    expect(screen.queryByRole('button', { name: 'Change result' })).toBeNull();
    unmount();
    signInAs('u-huy');
    const second = render(<InterviewsSection {...ctx(app.id)} />);
    expect(screen.getByRole('button', { name: 'Change result' })).toBeInTheDocument();
    second.unmount();
    signInAs('u-hoa');
    render(<InterviewsSection {...ctx(app.id)} />);
    expect(screen.getByRole('button', { name: 'Change result' })).toBeInTheDocument();
  });

  it('pass → fail needs a reason, keeps the stage, sends nothing and hints at a manual move', () => {
    const { app, iv } = passedByHuy();
    const mails = s().emails.length;
    render(<InterviewsSection {...ctx(app.id)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change result' }));
    const dialog = screen.getByRole('dialog', { name: /Change result: Technical Interview/ });
    expect(within(dialog).getByRole('radio', { name: 'Not passed' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Passed' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save change' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter a reason.');
    expect(fresh(app.id).interviews!.find((x) => x.id === iv.id)!.result?.outcome).toBe('pass');
    fireEvent.change(within(dialog).getByLabelText('Reason for the change'), { target: { value: 'Wrong candidate' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save change' }));
    const after = fresh(app.id);
    const round = after.interviews!.find((x) => x.id === iv.id)!;
    expect(round.result).toMatchObject({ outcome: 'fail', by: 'u-admin', note: 'Wrong candidate' });
    expect(round.resultHistory).toMatchObject([{ from: 'pass', outcome: 'fail', by: 'u-admin', reason: 'Wrong candidate' }]);
    expect(after.stage).toBe('interview');
    expect(s().emails).toHaveLength(mails);
    expect(s().activities.some((a) => a.type === 'round_result_changed' && a.applicationId === app.id && /passed → failed/.test(a.detail))).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent('The candidate is at Technical Interview. Move or reject them manually if needed.');
  });

  it('is hidden on a handed-off application', () => {
    const { app } = passedByHuy();
    useStore.setState((st) => ({ applications: st.applications.map((a) => (a.id === app.id ? { ...a, handoff: { at: '2026-01-01', by: 'u-thu', target: 'HRM' } } : a)) }));
    render(<InterviewsSection {...ctx(app.id)} />);
    expect(screen.queryByRole('button', { name: 'Change result' })).toBeNull();
  });
});

describe('Pipeline settings: InApps process', () => {
  it('asks before replacing the columns, then saves the rounds with their names', () => {
    // A job on its own columns (no Assessment), so the template changes them.
    useStore.setState((st) => ({ jobs: st.jobs.map((j) => (j.id === JOB ? { ...j, pipeline: ['screening', 'interview', 'final_interview', 'offer'], stageNames: undefined } : j)) }));
    const job = s().jobs.find((j) => j.id === JOB)!;
    render(<PipelineConfigDrawer job={job} open onClose={() => {}} />);
    // The draft note is for PM / HR, not shown to users.
    expect(screen.queryByText(/waiting for HR to confirm the rounds/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Apply InApps process' }));
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Apply' }));
    expect(screen.getAllByTestId(/^col-/).map((el) => el.dataset.testid)).toEqual([
      'col-new', 'col-screening', 'col-assessment', 'col-interview', 'col-final_interview', 'col-offer', 'col-hired', 'col-rejected',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    const saved = s().jobs.find((j) => j.id === JOB)!;
    expect(saved.pipeline).toEqual(['screening', 'assessment', 'interview', 'final_interview', 'offer']);
    // The template's names are the standard labels, so none needs storing; the columns read the InApps names.
    expect(saved.stageNames).toEqual({});
    expect(INAPPS_PIPELINE.map((st) => jobStageLabel(saved, st, 'en'))).toEqual(['Screening', 'Assessment', 'Technical Interview', 'Manager Interview', 'Offer']);
    expect(INAPPS_PIPELINE.map((st) => jobStageLabel(saved, st, 'vi'))).toEqual(['Sàng lọc hồ sơ', 'Bài test', 'Phỏng vấn chuyên môn', 'Phỏng vấn quản lý', 'Offer']);
  });
});

describe('current round visibility (demo data)', () => {
  it('the InApps demo jobs carry rounds with results, shown as a compact trail', () => {
    const job8 = s().jobs.find((j) => j.id === 'job-8')!;
    expect(job8.pipeline).toEqual(['screening', 'assessment', 'interview', 'final_interview', 'offer']);
    const offer = s().applications.find((a) => a.jobId === 'job-8' && a.stage === 'offer')!;
    expect(offer.interviews!.map((iv) => [iv.stage, iv.result?.outcome])).toEqual([['assessment', 'pass'], ['interview', 'pass'], ['final_interview', 'pass']]);
    render(<RoundTrail app={offer} job={job8} />);
    const items = within(screen.getByTestId('round-trail')).getAllByRole('listitem').map((li) => li.textContent);
    expect(items[0]).toMatch(/^Assessment · Passed · /);
    expect(items).toHaveLength(3);
  });
});
