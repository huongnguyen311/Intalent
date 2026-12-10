import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../../components/Toast';
import { buildSeed } from '../../data/seed';
import { TEMPLATE } from '../../domain/hiring';
import { useStore } from '../../store/store';
import { PromptsTable } from './PromptsTable';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

const setLang = (lang: 'en' | 'vi') => useStore.setState((s) => ({ ui: { ...s.ui, lang } }));
const emails = () => useStore.getState().prompts.filter((p) => p.id.startsWith('email-'));

beforeEach(() => {
  useStore.setState({ ...buildSeed() });
});

describe('PromptsTable: email templates', () => {
  it('shows built-in names and descriptions in Vietnamese, Vietnamese dates and "Sửa mẫu email" labels', () => {
    setLang('vi');
    render(<PromptsTable items={emails()} title="systemConfig.email.title" desc="systemConfig.email.desc" noun="items" />);
    expect(screen.getByText('Thư mời phỏng vấn')).toBeInTheDocument();
    expect(screen.getByText('Gửi khi lên lịch phỏng vấn')).toBeInTheDocument();
    expect(screen.queryByText('Interview Invitation')).toBeNull();
    expect(screen.queryByText(/Sent when/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Sửa mẫu email: Thư mời phỏng vấn' })).toBeInTheDocument();
    // 10/03/2026 (day first), not the US 3/10/2026.
    expect(screen.getAllByText(/10\/03\/2026/).length).toBeGreaterThan(0);
  });

  it('keeps an edited description as typed, and English in the English UI', () => {
    useStore.setState((s) => ({ prompts: s.prompts.map((p) => (p.id === TEMPLATE.offer ? { ...p, description: 'Mô tả riêng' } : p)) }));
    setLang('en');
    render(<PromptsTable items={emails()} title="systemConfig.email.title" desc="systemConfig.email.desc" noun="items" />);
    expect(screen.getByText('Interview Invitation')).toBeInTheDocument();
    expect(screen.getByText('Mô tả riêng')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit email template: Interview Invitation' })).toBeInTheDocument();
  });

  it('the editor saves an English subject with placeholders', () => {
    setLang('en');
    render(<PromptsTable items={emails()} title="systemConfig.email.title" desc="systemConfig.email.desc" noun="items" />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit email template: Rejection' }));
    fireEvent.click(screen.getByRole('tab', { name: 'English' }));
    expect(screen.getByLabelText('Subject')).toHaveValue('Your application – {{job}}');
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'About {{job}}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(useStore.getState().prompts.find((p) => p.id === TEMPLATE.rejection)!.subject).toBe('About {{job}}');
  });

  it('saving an email template says later emails use the new text (not "the demo does not run it")', () => {
    setLang('vi');
    vi.mocked(toast).mockClear();
    render(<PromptsTable items={emails()} title="systemConfig.email.title" desc="systemConfig.email.desc" noun="items" />);
    fireEvent.click(screen.getByRole('button', { name: 'Sửa mẫu email: Thư mời phỏng vấn' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(toast).toHaveBeenCalledWith('Đã lưu mẫu email. Các email gửi sau sẽ dùng nội dung mới.');
  });
});

describe('PromptsTable: AI prompts', () => {
  const prompts = () => useStore.getState().prompts.filter((p) => p.id.startsWith('prompt-'));

  it('shows built-in prompt names and descriptions in Vietnamese, a renamed one as typed', () => {
    useStore.setState((s) => ({ prompts: s.prompts.map((p) => (p.id === 'prompt-jd-generation' ? { ...p, name: 'My JD prompt' } : p)) }));
    setLang('vi');
    render(<PromptsTable items={prompts()} title="systemConfig.prompts.title" desc="systemConfig.prompts.desc" noun="items" />);
    expect(screen.getByText('Đánh giá ứng viên')).toBeInTheDocument();
    expect(screen.getByText('Dùng để đánh giá ứng viên trong AI Chat')).toBeInTheDocument();
    expect(screen.queryByText('Candidate Evaluation')).toBeNull();
    expect(screen.getByText('My JD prompt')).toBeInTheDocument();
  });

  it('keeps the stored English names in the English UI', () => {
    setLang('en');
    render(<PromptsTable items={prompts()} title="systemConfig.prompts.title" desc="systemConfig.prompts.desc" noun="items" />);
    expect(screen.getByText('Candidate Evaluation')).toBeInTheDocument();
    expect(screen.getByText('Jd Matching')).toBeInTheDocument();
  });
});
