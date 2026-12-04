import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildEmailTemplates, buildSeed } from '../../data/seed';
import { EMAIL_LANG, fillTemplate, stageEmail, TEMPLATE, templateSubject, templateText } from '../../domain/hiring';
import { inappsProcess } from '../../domain/rounds';
import type { Application, Interview, Stage } from '../../domain/types';
import { MoveDialog } from '../pipeline/MoveDialog';
import { PipelineConfigDrawer } from '../pipeline/PipelineConfigDrawer';
import { useStageMove } from '../pipeline/useStageMove';
import { PromptEditor } from '../system-config/PromptEditor';
import { PERSIST_KEY, PERSIST_VERSION } from '../../store/persist';
import { signInAs } from '../../store/session';
import { createDemoStore, useStore } from '../../store/store';
import { EmailComposer } from './EmailComposer';
import { emailVars, sendTemplate, trySendTemplate } from './emailVars';
import { toast } from '../../components/Toast';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

beforeEach(() => {
  useStore.setState({ ...buildSeed() });
  signInAs('u-admin');
});
afterEach(() => signInAs(undefined));

const s = () => useStore.getState();
/** A screening card whose candidate has an email address. */
const screeningApp = () => s().applications.find((a) => a.stage === 'screening' && !a.handoff && s().candidates.find((c) => c.id === a.candidateId)?.email)!;

describe('email template library', () => {
  it('has 9 templates, each with an English and a Vietnamese subject and body', () => {
    const tpls = buildSeed().prompts.filter((p) => p.id.startsWith('email-'));
    expect(tpls).toHaveLength(9);
    expect(tpls.map((p) => p.id)).toEqual(expect.arrayContaining(Object.values(TEMPLATE)));
    for (const p of tpls) {
      expect(p.text.trim()).not.toBe('');
      expect(p.subjectVi?.trim()).toBeTruthy();
      expect(p.textVi).toMatch(/Đội ngũ tuyển dụng InApps/);
      // Both languages use the same placeholders, so either version fills the same way.
      const vars = (x: string) => [...new Set(x.match(/\{\{\w+\}\}/g))].sort();
      expect(vars(p.textVi!)).toEqual(vars(p.text));
    }
  });

  it('fills the new round placeholders and picks the language', () => {
    const tpl = buildEmailTemplates().find((p) => p.id === TEMPLATE.reschedule)!;
    const vars = { name: 'An', job: 'Dev', oldTime: 'Mon 01/01 · 09:00', time: 'Tue 02/01 · 10:00', place: 'Room 2' };
    expect(fillTemplate(templateText(tpl, 'vi'), vars)).toContain('Thời gian cũ: Mon 01/01 · 09:00\nThời gian mới: Tue 02/01 · 10:00');
    expect(fillTemplate(templateText(tpl, 'en'), vars)).toContain('Previous time: Mon 01/01 · 09:00');
    expect(templateSubject(tpl, 'vi')).toBe('Thay đổi lịch phỏng vấn – {{job}}');
    expect(templateSubject(tpl, 'en')).toBe('Interview rescheduled – {{job}}');
    const passed = buildEmailTemplates().find((p) => p.id === TEMPLATE.roundPassed)!;
    expect(fillTemplate(templateText(passed, 'vi'), { name: 'An', job: 'Dev', round: 'Technical', nextStep: 'Final interview' }))
      .toContain('vượt qua vòng Technical cho vị trí Dev.\n\nBước tiếp theo: Final interview');
  });

  it('fills placeholders in the subject like the body and never appends the job', () => {
    const app = screeningApp();
    const job = s().jobs.find((j) => j.id === app.jobId)!;
    expect(sendTemplate(TEMPLATE.update, app.id, 'u-admin', 'vi')).toBe(true);
    expect(s().emails[s().emails.length - 1].subject).toBe(`Cập nhật tình trạng hồ sơ – ${job.title}`);
    expect(sendTemplate(TEMPLATE.update, app.id, 'u-admin', 'en')).toBe(true);
    expect(s().emails[s().emails.length - 1].subject).toBe(`Application update – ${job.title}`);
  });

  it('the invitation without an interview is not sent: the missing placeholders are reported', () => {
    const app = screeningApp();
    const before = s().emails.length;
    expect(trySendTemplate(TEMPLATE.interview, app.id, 'u-admin', 'vi')).toEqual({ sent: false, missing: ['time', 'place'] });
    expect(sendTemplate(TEMPLATE.interview, app.id, 'u-admin', 'vi')).toBe(false);
    expect(vi.mocked(toast)).toHaveBeenCalledWith('Email not sent: missing {{time}}, {{place}}.', 'error');
    // The store refuses one too, whoever calls it.
    expect(s().sendEmail({ candidateId: app.candidateId, applicationId: app.id, subject: 'Hi {{name}}', body: 'x' }, 'u-admin')).toBeNull();
    expect(s().emails).toHaveLength(before);
  });

  it('emailVars takes caller values (extra) over computed ones', () => {
    const app = screeningApp();
    const c = s().candidates.find((x) => x.id === app.candidateId)!;
    expect(emailVars(c, 'vi', app, undefined, undefined, { oldTime: 'X', nextStep: 'Y' })).toMatchObject({ oldTime: 'X', nextStep: 'Y', name: c.name });
  });

  it('sendTemplate writes the Vietnamese version by default and logs it as sent by the user (manual)', () => {
    const app = screeningApp();
    expect(EMAIL_LANG).toBe('vi');
    expect(sendTemplate(TEMPLATE.thanks, app.id, 'u-admin', EMAIL_LANG, undefined, { round: 'HR' })).toBe(true);
    const mail = s().emails[s().emails.length - 1];
    expect(mail).toMatchObject({ templateId: TEMPLATE.thanks, applicationId: app.id, by: 'u-admin' });
    expect(mail.auto).toBeUndefined();
    expect(mail.subject.startsWith('Cảm ơn anh/chị đã tham gia phỏng vấn')).toBe(true);
    expect(mail.subject).not.toMatch(/\{\{/);
    expect(mail.body).toContain('tham gia buổi HR cho vị trí');
  });
});

describe('composer language switch', () => {
  const open = () => {
    const app = screeningApp();
    const iv = s().scheduleInterview(app.id, { round: 'Technical', at: '2099-01-10T10:00', durationMin: 60, mode: 'online', place: 'https://meet.example/x', interviewers: ['u-admin'] }, 'u-admin') as Interview;
    render(<EmailComposer open candidateId={app.candidateId} applicationId={app.id} templateId={TEMPLATE.interview} interview={iv} onClose={() => {}} />);
  };
  const body = () => (screen.getByLabelText('Message') as HTMLTextAreaElement).value;

  it('opens in the UI language and reloads the template in Vietnamese when switched', () => {
    open();
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true');
    expect(body()).toContain('We would like to invite you');
    expect((screen.getByLabelText('Subject') as HTMLInputElement).value).toMatch(/^Interview invitation – /);
    fireEvent.click(screen.getByRole('button', { name: 'VI' }));
    expect(body()).toContain('InApps trân trọng mời anh/chị');
    expect(body()).toContain('https://meet.example/x');
    expect((screen.getByLabelText('Subject') as HTMLInputElement).value).toMatch(/^Thư mời phỏng vấn – /);
  });

  it('opens in Vietnamese when the UI is in Vietnamese', () => {
    useStore.setState((st) => ({ ui: { ...st.ui, lang: 'vi' } }));
    open();
    expect(screen.getByRole('button', { name: 'VI' })).toHaveAttribute('aria-pressed', 'true');
    expect((screen.getByLabelText('Nội dung') as HTMLTextAreaElement).value).toContain('InApps trân trọng mời anh/chị');
  });

  it('uses the normal UI font and previews the message as the candidate sees it', () => {
    open();
    expect(screen.getByLabelText('Message').className).not.toContain('font-mono');
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi {{name}}, see you soon.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    const preview = screen.getByTestId('email-preview');
    expect(preview).toHaveTextContent(/Hi [A-Z][^{]+, see you soon\./);
    expect(preview).not.toHaveTextContent('{{name}}');
    expect(screen.queryByLabelText('Message')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(body()).toBe('Hi {{name}}, see you soon.');
  });

  it('lists templates by name and blocks Send while a placeholder is unfilled, highlighting it', () => {
    const app = screeningApp();
    render(<EmailComposer open candidateId={app.candidateId} applicationId={app.id} templateId={TEMPLATE.interview} onClose={() => {}} />);
    expect(screen.getByRole('option', { name: 'Interview Invitation' })).toBeInTheDocument();
    expect(screen.getByTestId('email-missing')).toHaveTextContent('{{time}}, {{place}}');
    expect(screen.getByLabelText('Message')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hẹn anh/chị 10:00 thứ Hai.' } });
    expect(screen.queryByTestId('email-missing')).toBeNull();
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Lịch {{round}}' } });
    expect(screen.getByLabelText('Subject')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Lịch phỏng vấn' } });
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('asks before replacing edited text, and keeps it when the user says so', () => {
    open();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'My own words' } });
    fireEvent.click(screen.getByRole('button', { name: 'VI' }));
    const alert = screen.getByRole('alert');
    expect(body()).toBe('My own words');
    fireEvent.click(within(alert).getByRole('button', { name: 'Keep my text' }));
    expect(body()).toBe('My own words');
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'VI' }));
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Replace' }));
    expect(body()).toContain('InApps trân trọng mời anh/chị');
  });
});

describe('System Config editor', () => {
  it('edits the Vietnamese and English versions on their own tabs', () => {
    const tpl = s().prompts.find((p) => p.id === TEMPLATE.rejection)!;
    render(<PromptEditor prompt={tpl} onClose={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Vietnamese' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Kết quả' } });
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Chào {{name}}' } });
    fireEvent.click(screen.getByRole('tab', { name: 'English' }));
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Hi {{name}}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(s().prompts.find((p) => p.id === TEMPLATE.rejection)).toMatchObject({ subjectVi: 'Kết quả', textVi: 'Chào {{name}}', text: 'Hi {{name}}' });
  });
});

describe('per-stage email setting', () => {
  it('defaults: interview rounds offer the update email, Rejected the rejection, both ask', () => {
    expect(stageEmail(undefined, 'interview')).toEqual({ template: TEMPLATE.update, mode: 'ask' });
    expect(stageEmail(undefined, 'final_interview')).toEqual({ template: TEMPLATE.update, mode: 'ask' });
    expect(stageEmail(undefined, 'rejected')).toEqual({ template: TEMPLATE.rejection, mode: 'ask' });
    expect(stageEmail(undefined, 'hired')).toBeUndefined();
    expect(stageEmail({ stageEmails: { interview: { template: '', mode: 'ask' } } }, 'interview')).toBeUndefined();
    expect(stageEmail(undefined, 'screening')).toEqual({ template: TEMPLATE.update, mode: 'ask' });
    expect(stageEmail(undefined, 'custom_1')).toEqual({ template: TEMPLATE.update, mode: 'ask' });
  });

  it('Offer sends the offer letter only when the card has a live offer, else the update', () => {
    expect(stageEmail(undefined, 'offer')).toEqual({ template: TEMPLATE.offer, mode: 'ask' });
    expect(stageEmail(undefined, 'offer', {})).toEqual({ template: TEMPLATE.update, mode: 'ask' });
    const offer = { status: 'draft' } as NonNullable<Application['offer']>;
    expect(stageEmail(undefined, 'offer', { offer })).toEqual({ template: TEMPLATE.offer, mode: 'ask' });
    expect(stageEmail(undefined, 'offer', { offer: { ...offer, status: 'declined' } })).toEqual({ template: TEMPLATE.update, mode: 'ask' });
  });

  it('saved settings pointing at the invitation or reschedule read as the update, in ask mode', () => {
    for (const template of [TEMPLATE.interview, TEMPLATE.reschedule]) {
      expect(stageEmail({ stageEmails: { assessment: { template, mode: 'auto' } } }, 'assessment')).toEqual({ template: TEMPLATE.update, mode: 'ask' });
    }
  });

  it('auto mode pre-ticks the email box; ask leaves it unticked', () => {
    const { rerender } = render(<MoveDialog open name="An" to="interview" canEmail emailMode="auto" emailTemplate="Thư mời phỏng vấn" onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByRole('checkbox', { name: /automatically/ })).toBeChecked();
    expect(screen.getByText('Template: Thư mời phỏng vấn')).toBeInTheDocument();
    rerender(<MoveDialog open={false} name="An" to="interview" canEmail emailMode="ask" onCancel={() => {}} onConfirm={() => {}} />);
    rerender(<MoveDialog open name="An" to="interview" canEmail emailMode="ask" onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByRole('checkbox', { name: /Email the candidate/ })).not.toBeChecked();
  });

  it('is saved from Pipeline settings', () => {
    const app = screeningApp();
    const job = s().jobs.find((j) => j.id === app.jobId)!;
    render(<PipelineConfigDrawer job={job} open onClose={() => {}} />);
    const row = screen.getByTestId('stage-email-interview');
    const picker = within(row).getByRole('combobox', { name: /Email template for/ });
    // The invitation / reschedule need an interview: they are not offered on a stage move.
    const offered = within(picker).getAllByRole('option').map((o) => (o as HTMLOptionElement).value);
    expect(offered).not.toContain(TEMPLATE.interview);
    expect(offered).not.toContain(TEMPLATE.reschedule);
    // Options show the template name, not its subject.
    expect(within(picker).getByRole('option', { name: 'Round Passed' })).toBeInTheDocument();
    fireEvent.change(picker, { target: { value: TEMPLATE.roundPassed } });
    fireEvent.change(within(row).getByRole('combobox', { name: /When to send for/ }), { target: { value: 'auto' } });
    fireEvent.change(within(screen.getByTestId('stage-email-rejected')).getByRole('combobox', { name: /Email template for/ }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    // Only the changed stages are stored; the others keep following the defaults.
    expect(s().jobs.find((j) => j.id === job.id)!.stageEmails).toEqual({
      interview: { template: TEMPLATE.roundPassed, mode: 'auto' },
      rejected: { template: '', mode: 'ask' },
    });
  });

  function Harness({ appId, to }: { appId: string; to: Stage }) {
    const { move, dialog } = useStageMove();
    return (
      <>
        <button onClick={() => move(appId, to)}>go</button>
        {dialog}
      </>
    );
  }

  it('a saved automatic invitation on a stage reads as the update in ask mode; the move offers to schedule instead', () => {
    const app = screeningApp();
    useStore.setState({ jobs: s().jobs.map((j) => (j.id === app.jobId ? { ...j, stageEmails: { interview: { template: TEMPLATE.interview, mode: 'auto' } } } : j)) });
    const before = s().emails.length;
    render(<Harness appId={app.id} to="interview" />);
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('checkbox', { name: /Email the candidate/ })).not.toBeChecked();
    expect(within(dialog).getByText('Template: Application Update')).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Schedule the interview now' })).toBeChecked();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(s().applications.find((a) => a.id === app.id)!.stage).toBe('interview');
    expect(s().emails).toHaveLength(before);
    // The schedule dialog opens after the move; its own "send invitation" covers the invite.
    const schedule = screen.getByRole('dialog', { name: 'Schedule interview' });
    fireEvent.click(within(schedule).getByRole('button', { name: 'Schedule' }));
    const iv = s().applications.find((a) => a.id === app.id)!.interviews!.slice(-1)[0];
    const mail = s().emails[s().emails.length - 1];
    // HR ticked "send invitation": theirs, not the system's.
    expect(mail).toMatchObject({ applicationId: app.id, templateId: TEMPLATE.interview, interviewId: iv.id, by: 'u-admin' });
    expect(mail.auto).toBeUndefined();
    expect(mail.subject).toMatch(/^Thư mời phỏng vấn – /);
    expect(mail.subject + mail.body).not.toMatch(/\{\{/);
  });

  it('the schedule box starts unticked when the card already has an upcoming round for that stage, and is absent elsewhere', () => {
    const app = screeningApp();
    s().scheduleInterview(app.id, { round: 'HR', stage: 'interview', at: '2099-01-10T10:00', durationMin: 60, mode: 'online', place: '', interviewers: ['u-admin'] }, 'u-admin', { advance: false });
    const { unmount } = render(<Harness appId={app.id} to="interview" />);
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(within(screen.getByRole('dialog')).getByRole('checkbox', { name: 'Schedule the interview now' })).not.toBeChecked();
    unmount();
    render(<Harness appId={app.id} to="rejected" />);
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(within(screen.getByRole('dialog')).queryByRole('checkbox', { name: 'Schedule the interview now' })).toBeNull();
  });

  it('an automatic email with a placeholder nothing can fill is held back', () => {
    const app = screeningApp();
    // A custom stage-move template asking for {{time}} while the card has no interview.
    useStore.setState({
      prompts: s().prompts.map((p) => (p.id === TEMPLATE.update ? { ...p, textVi: 'Hẹn {{time}} tại {{place}}' } : p)),
      jobs: s().jobs.map((j) => (j.id === app.jobId ? { ...j, stageEmails: { interview: { template: TEMPLATE.update, mode: 'auto' } } } : j)),
    });
    const before = s().emails.length;
    render(<Harness appId={app.id} to="interview" />);
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Move' }));
    expect(s().applications.find((a) => a.id === app.id)!.stage).toBe('interview');
    expect(s().emails).toHaveLength(before);
    expect(vi.mocked(toast)).toHaveBeenCalledWith('Email not sent: missing {{time}}, {{place}}.', 'error');
  });

  describe('"Round passed" sent with a stage move', () => {
    /** A job-1 card on the InApps process in Bài test, with Phỏng vấn chuyên môn set to send "Round passed" in `mode`. */
    function hrCard(mode: 'ask' | 'auto') {
      const app = s().applications.find((a) => a.jobId === 'job-1' && a.stage === 'assessment' && !a.handoff && s().candidates.find((c) => c.id === a.candidateId)?.email)!;
      useStore.setState({
        jobs: s().jobs.map((j) => (j.id === 'job-1' ? { ...j, ...inappsProcess('vi'), stageEmails: { interview: { template: TEMPLATE.roundPassed, mode } } } : j)),
        // No interview record at all: {{round}} still comes from the column being left.
        applications: s().applications.map((a) => (a.id === app.id ? { ...a, interviews: undefined } : a)),
      });
      return app;
    }
    const lastMail = () => s().emails[s().emails.length - 1];

    it('names the round being left and the column moved to, even with no interview record (auto mode = system)', () => {
      const app = hrCard('auto');
      const before = s().emails.length;
      vi.mocked(toast).mockClear();
      render(<Harness appId={app.id} to="interview" />);
      fireEvent.click(screen.getByRole('button', { name: 'go' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Move' }));
      expect(s().emails).toHaveLength(before + 1);
      const mail = lastMail();
      expect(mail).toMatchObject({ templateId: TEMPLATE.roundPassed, applicationId: app.id, auto: true });
      expect(mail.body).toContain('đã vượt qua vòng Bài test cho vị trí');
      expect(mail.body).toContain('Bước tiếp theo: Phỏng vấn chuyên môn');
      expect(vi.mocked(toast)).not.toHaveBeenCalledWith(expect.anything(), 'error');
    });

    it('uses the latest round held in the column left even when a later round is booked; ticked in ask mode = manual', () => {
      const app = hrCard('ask');
      s().scheduleInterview(app.id, { round: 'Bài test', stage: 'assessment', at: '2026-01-05T10:00', durationMin: 90, mode: 'online', place: 'x', interviewers: ['u-quang'] }, 'u-admin', { advance: false });
      s().scheduleInterview(app.id, { round: 'Phỏng vấn chuyên môn', stage: 'interview', at: '2099-01-10T10:00', durationMin: 60, mode: 'online', place: 'x', interviewers: ['u-quang'] }, 'u-admin', { advance: false });
      render(<Harness appId={app.id} to="interview" />);
      fireEvent.click(screen.getByRole('button', { name: 'go' }));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(within(dialog).getByRole('checkbox', { name: /Email the candidate/ }));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
      const mail = lastMail();
      expect(mail.templateId).toBe(TEMPLATE.roundPassed);
      expect(mail.body).toContain('vượt qua vòng Bài test');
      expect(mail.body).toContain('Bước tiếp theo: Phỏng vấn chuyên môn');
      expect(mail.body).not.toContain('Phỏng vấn quản lý');
      expect(mail.auto).toBeUndefined();
    });
  });

  it('ask mode keeps today\'s behaviour: nothing is sent unless HR ticks the box', () => {
    const app = screeningApp();
    const before = s().emails.length;
    render(<Harness appId={app.id} to="interview" />);
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('checkbox', { name: /Email the candidate/ })).not.toBeChecked();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(s().emails).toHaveLength(before);
  });
});

describe('persisted state from before the Vietnamese templates', () => {
  function memoryStorage(initial: Record<string, string>): Storage {
    const m = new Map(Object.entries(initial));
    return {
      get length() { return m.size; },
      clear: () => m.clear(),
      getItem: (k) => m.get(k) ?? null,
      key: (i) => Array.from(m.keys())[i] ?? null,
      removeItem: (k) => void m.delete(k),
      setItem: (k, v) => void m.set(k, v),
    };
  }

  it('gets the new templates and the Vietnamese versions, keeping edits', () => {
    const seed = buildSeed();
    const newIds: string[] = [TEMPLATE.reschedule, TEMPLATE.thanks, TEMPLATE.roundPassed, TEMPLATE.cancelled];
    const old = seed.prompts
      .filter((p) => !newIds.includes(p.id))
      .map(({ subjectVi: _s, textVi: _t, ...p }) => (p.id === TEMPLATE.rejection ? { ...p, text: 'Edited EN' } : p));
    const raw = JSON.stringify({ version: PERSIST_VERSION, state: { ...seed, prompts: old } });
    const st = createDemoStore(memoryStorage({ [PERSIST_KEY]: raw })).getState();
    const emails = st.prompts.filter((p) => p.id.startsWith('email-'));
    expect(emails).toHaveLength(9);
    expect(emails.every((p) => !!p.textVi && !!p.subjectVi)).toBe(true);
    expect(st.prompts.find((p) => p.id === TEMPLATE.rejection)).toMatchObject({ text: 'Edited EN', subjectVi: 'Kết quả ứng tuyển – {{job}}', subject: 'Your application – {{job}}' });
  });

  it('old saves get the English subject; an untouched Vietnamese subject gains {{job}}, an edited one stays', () => {
    const seed = buildSeed();
    const old = seed.prompts.map(({ subject: _s, ...p }) => {
      if (p.id === TEMPLATE.offer) return { ...p, subjectVi: 'Thư mời nhận việc' };
      if (p.id === TEMPLATE.rejection) return { ...p, subjectVi: 'Thông báo của tôi' };
      return p;
    });
    const raw = JSON.stringify({ version: PERSIST_VERSION, state: { ...seed, prompts: old } });
    const st = createDemoStore(memoryStorage({ [PERSIST_KEY]: raw })).getState();
    expect(st.prompts.find((p) => p.id === TEMPLATE.offer)).toMatchObject({ subject: 'Job offer – {{job}}', subjectVi: 'Thư mời nhận việc – {{job}}' });
    expect(st.prompts.find((p) => p.id === TEMPLATE.rejection)!.subjectVi).toBe('Thông báo của tôi');
  });
});
