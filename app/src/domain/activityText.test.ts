import { describe, expect, it } from 'vitest';
import { parseStageChange } from './activityText';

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
