import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Stage } from '../../domain/types';
import { Funnel, funnelStages } from './Funnel';

// Strictly falling counts, so no optional stage is folded away as a pass-through.
const funnelOf = (stages: Stage[]) => stages.map((stage, i) => ({ stage, reached: 100 - i * 7 }));

describe('Conversion funnel', () => {
  it('draws one bar per stage when the steps fit across the panel', () => {
    render(<Funnel funnel={funnelOf(['new', 'screening', 'interview', 'final_interview', 'offer', 'hired'])} />);
    expect(screen.getByTestId('funnel-bars').children).toHaveLength(6);
    expect(screen.getByTestId('funnel-rows')).toHaveClass('sm:hidden');
  });

  it('falls back to rows at every width when there are too many stages for bars (fixture keeps every stage it is given)', () => {
    const many: Stage[] = ['new', 'ai_screening', 'screening', 'interview', 'assessment', 'final_interview', 'custom_1', 'custom_2', 'offer', 'hired'];
    window.history.pushState({}, '', '/?fixture=mockup');
    try {
      render(<Funnel funnel={funnelOf(many)} />);
      expect(screen.queryByTestId('funnel-bars')).toBeNull();
      expect(screen.getByTestId('funnel-rows').children).toHaveLength(10);
      expect(screen.getByTestId('funnel-rows')).not.toHaveClass('sm:hidden');
    } finally {
      window.history.pushState({}, '', '/');
    }
  });

  it('leaves out an optional stage nobody stopped at', () => {
    render(<Funnel funnel={[{ stage: 'new', reached: 10 }, { stage: 'ai_screening', reached: 8 }, { stage: 'screening', reached: 8 }, { stage: 'hired', reached: 2 }]} />);
    expect(screen.getByTestId('funnel-rows').children).toHaveLength(3);
  });

  it('notes that the cross-job funnel uses standard stage names (app mode only)', () => {
    const { unmount } = render(<Funnel funnel={funnelOf(['new', 'screening', 'hired'])} />);
    expect(screen.getByTestId('funnel-standard-names')).toHaveTextContent('Standard stage names; each job may rename its stages.');
    unmount();
    window.history.pushState({}, '', '/?fixture=mockup');
    try {
      render(<Funnel funnel={funnelOf(['new', 'screening', 'hired'])} />);
      expect(screen.queryByTestId('funnel-standard-names')).toBeNull();
    } finally {
      window.history.pushState({}, '', '/');
    }
  });
});

describe('Conversion funnel rounds match the pass-rate table (app)', () => {
  const STD: Stage[] = ['new', 'ai_screening', 'screening', 'interview', 'assessment', 'final_interview', 'offer', 'hired'];
  // Assessment nobody stopped at: same count as the step after it (the old rule folded it away).
  const passThrough = [
    { stage: 'new' as Stage, reached: 40 }, { stage: 'ai_screening' as Stage, reached: 30 }, { stage: 'screening' as Stage, reached: 30 },
    { stage: 'interview' as Stage, reached: 20 }, { stage: 'assessment' as Stage, reached: 12 }, { stage: 'final_interview' as Stage, reached: 12 },
    { stage: 'offer' as Stage, reached: 6 }, { stage: 'hired' as Stage, reached: 4 },
  ];
  const names = () => [...screen.getByTestId('funnel-rows').children].map((li) => li.querySelector('span')!.textContent);

  it('uses New, the standard stages any job runs, and Hired', () => {
    expect(funnelStages([{ pipeline: ['screening', 'interview', 'assessment', 'final_interview', 'offer'] }])).toEqual(
      ['new', 'screening', 'interview', 'assessment', 'final_interview', 'offer', 'hired'],
    );
    expect(funnelStages([])).toBeUndefined();
    expect(funnelStages([{ pipeline: STD.slice(1, -1) }])).toEqual(STD);
  });

  it('shows Assessment when a job runs it, even if everyone passed through it, and drops stages no job runs', () => {
    render(<Funnel funnel={passThrough} jobs={[{ pipeline: ['screening', 'interview', 'assessment', 'final_interview', 'offer'] }]} />);
    expect(names()).toEqual(['New', 'HR Screening', '1st Interview', 'Assessment', '2nd Interview', 'Offer', 'Hired']);
  });

  it('keeps the old rule in the mockup fixture', () => {
    window.history.pushState({}, '', '/?fixture=mockup');
    try {
      render(<Funnel funnel={passThrough} jobs={[{ pipeline: ['screening', 'interview', 'assessment', 'final_interview', 'offer'] }]} />);
      expect(names()).not.toContain('Assessment');
    } finally {
      window.history.pushState({}, '', '/');
    }
  });
});
