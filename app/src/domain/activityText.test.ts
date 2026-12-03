import { describe, expect, it } from 'vitest';
import { translate } from '../i18n/translate';
import { localizeActivityDetail, parseStageChange } from './activityText';
import { interviewTime } from './hiring';
import type { Activity } from './types';

const move = (detail: string) => parseStageChange({ type: 'stage_changed', detail });

describe('parseStageChange', () => {
  it('reads the seed form "Moved to <stage>"', () => {
    expect(move('Moved to screening')).toEqual({ to: 'screening' });
  });

  it('reads the live form with reject category and note', () => {
    expect(move('new to interview')).toEqual({ from: 'new', to: 'interview' });
    expect(move('screening to rejected [salary]: Asked for 2x: too much')).toEqual({ from: 'screening', to: 'rejected', code: 'salary', note: 'Asked for 2x: too much' });
    expect(move('interview to final_interview: strong pair session')).toEqual({ from: 'interview', to: 'final_interview', note: 'strong pair session' });
  });

  it('leaves other activities and unknown text alone', () => {
    expect(parseStageChange({ type: 'email_sent', detail: 'Moved to screening' })).toBeUndefined();
    expect(move('Moved to the moon')).toBeUndefined();
    expect(move('something else entirely')).toBeUndefined();
  });
});

describe('localizeActivityDetail', () => {
  const vi = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate('vi', key, vars);
  const en = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate('en', key, vars);
  const line = (type: Activity['type'], detail: string, lang: 'en' | 'vi' = 'vi') => localizeActivityDetail({ type, detail }, lang === 'vi' ? vi : en, lang);

  it('keeps English exactly as logged', () => {
    expect(line('email_sent', 'Email sent: Interview invite', 'en')).toBe('Email sent: Interview invite');
  });

  it('renders the common lines in Vietnamese, times included', () => {
    expect(line('email_sent', 'Email sent: Interview invite')).toBe('Đã gửi email: Interview invite');
    expect(line('interview_scheduled', 'Round 1 scheduled for Fri 04/12/2026 · 10:00')).toBe(`Đã hẹn Round 1 lúc ${interviewTime('2026-12-04T10:00', 'vi')}`);
    expect(line('added_to_pipeline', 'Added to Senior React Developer via LinkedIn')).toBe('Đã thêm vào Senior React Developer qua LinkedIn');
    // Known sources and channels read in Vietnamese too; free-typed ones (LinkedIn, campaign names) stay as logged.
    expect(line('candidate_created', 'Added to Talent Pool via CV Upload')).toBe('Đã thêm vào Kho nhân tài qua Tải lên CV');
    expect(line('added_to_pipeline', 'Added to pipeline via careers (Careers page)')).toBe(vi('activity.text.addedToPipeline', { via: 'Trang tuyển dụng', source: 'Trang tuyển dụng' }));
    expect(line('ai_evaluated', 'AI evaluation v2: 84')).toBe('Đánh giá AI v2: 84');
    expect(line('round_result', 'Round 1: passed')).toBe(`Round 1: ${translate('vi', 'round.result.pass')}`);
    expect(line('interview_cancelled', 'Round 2 cancelled (candidate rejected)')).toBe(translate('vi', 'activity.round.cancelledOnClose', { round: 'Round 2' }));
  });

  it('leaves unknown lines as logged', () => {
    expect(line('config_updated', 'System config: Parse prompt (body)')).toBe('System config: Parse prompt (body)');
  });
});
