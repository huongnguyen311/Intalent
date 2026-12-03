import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../../data/seed';
import type { Application, Stage } from '../../domain/types';
import { useStore } from '../../store/store';
import { Board } from './Board';
import { commitMove, handleDrop } from './moves';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY - 60_000).toISOString();

function app(id: string, candidateId: string, stage: Stage, enteredDaysAgo: number, extra: Partial<Application> = {}): Application {
  const at = ago(enteredDaysAgo);
  return {
    id, candidateId, jobId: 'job-1', stage, source: 'Referral', via: 'manual', addedBy: 'u-thu',
    addedAt: at, stageEnteredAt: at, history: [{ stage, at, by: 'u-thu' }], comments: [], ...extra,
  };
}

let names: string[];

beforeEach(() => {
  const seed = buildSeed();
  names = seed.candidates.slice(0, 3).map((c) => c.name);
  const jobs = seed.jobs.map((j) => (j.id === 'job-1' ? { ...j, stageSla: { new: 2, screening: 3 } } : j));
  useStore.setState({
    ...seed,
    jobs,
    activities: [],
    applications: [
      app('a1', seed.candidates[0].id, 'screening', 4),
      app('a2', seed.candidates[1].id, 'screening', 1, { via: 'talent_pool', source: 'Talent Pool' }),
      app('a3', seed.candidates[2].id, 'new', 0),
    ],
  });
});

const job = (id = 'job-1') => useStore.getState().jobs.find((j) => j.id === id)!;
const renderBoard = (id = 'job-1') =>
  render(<MemoryRouter><Board job={job(id)} /></MemoryRouter>);
const card = (name: string) => screen.getByTestId(`card-${useStore.getState().applications.find((a) => useStore.getState().candidates.find((c) => c.id === a.candidateId)?.name === name)!.id}`);
const stageOf = (id: string) => useStore.getState().applications.find((a) => a.id === id)!.stage;

describe('Board', () => {
  it('drop on same column is a no-op', () => {
    const before = useStore.getState();
    expect(handleDrop('a1', 'screening')).toBe('none');
    expect(handleDrop('a1', null)).toBe('none');
    const after = useStore.getState();
    expect(after.applications).toBe(before.applications);
    expect(after.activities).toBe(before.activities);
  });

  it('drop on another column asks for a note, then commits and records it', () => {
    expect(handleDrop('a1', 'interview')).toBe('needs_note');
    expect(stageOf('a1')).toBe('screening');
    expect(commitMove('a1', 'interview', '')).toBe(true);
    const moved = useStore.getState().applications.find((a) => a.id === 'a1')!;
    expect(moved.stage).toBe('interview');
    expect(moved.history).toHaveLength(2);
    expect(useStore.getState().activities).toHaveLength(1);
  });

  it('drop on rejected asks reason and cancel keeps stage', () => {
    expect(handleDrop('a1', 'rejected')).toBe('needs_note');
    expect(stageOf('a1')).toBe('screening');

    renderBoard();
    fireEvent.click(within(card(names[0])).getByRole('button', { name: 'Move to…' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rejected' }));
    const dialog = screen.getByRole('dialog', { name: 'Reject candidate' });
    expect(within(dialog).getByRole('button', { name: 'Reject' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(stageOf('a1')).toBe('screening');
    expect(useStore.getState().activities).toHaveLength(0);
  });

  it('rejecting with a reason moves the card to Rejected', () => {
    renderBoard();
    fireEvent.click(within(card(names[0])).getByRole('button', { name: 'Move to…' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rejected' }));
    const dialog = screen.getByRole('dialog', { name: 'Reject candidate' });
    // A category is required before Reject is enabled.
    expect(within(dialog).getByRole('button', { name: 'Reject' })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Reason category'), { target: { value: 'salary' } });
    fireEvent.change(within(dialog).getByLabelText('Details (optional)'), { target: { value: 'Salary mismatch' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(useStore.getState().applications.find((a) => a.id === 'a1')).toMatchObject({ stage: 'rejected', rejectedReason: 'Salary mismatch', rejectedCode: 'salary' });
    expect(within(screen.getByTestId('column-rejected')).getByText(names[0])).toBeInTheDocument();
  });

  it('every move opens note dialog and cancel keeps stage', () => {
    renderBoard();
    fireEvent.click(within(card(names[2])).getByRole('button', { name: 'Move to…' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'HR Screening' }));
    const dialog = screen.getByRole('dialog', { name: 'Move to HR Screening' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(stageOf('a3')).toBe('new');
    expect(useStore.getState().applications.find((a) => a.id === 'a3')!.history).toHaveLength(1);
  });

  it('move with empty note allowed except rejected', () => {
    renderBoard();
    fireEvent.click(within(card(names[2])).getByRole('button', { name: 'Move to…' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'HR Screening' }));
    const dialog = screen.getByRole('dialog', { name: 'Move to HR Screening' });
    const ok = within(dialog).getByRole('button', { name: 'Move' });
    expect(ok).toBeEnabled();
    fireEvent.click(ok);
    const a = useStore.getState().applications.find((x) => x.id === 'a3')!;
    expect(a.stage).toBe('screening');
    expect(a.history[a.history.length - 1].note).toBeUndefined();
  });

  it('optional note saved on history entry and shown in the drawer', () => {
    renderBoard();
    fireEvent.click(within(card(names[2])).getByRole('button', { name: 'Move to…' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'HR Screening' }));
    const dialog = screen.getByRole('dialog', { name: 'Move to HR Screening' });
    fireEvent.change(within(dialog).getByLabelText('Note'), { target: { value: 'Hẹn PV thứ 5' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
    const a = useStore.getState().applications.find((x) => x.id === 'a3')!;
    expect(a.history[a.history.length - 1]).toMatchObject({ stage: 'screening', note: 'Hẹn PV thứ 5' });
    fireEvent.click(card(names[2]));
    expect(within(screen.getByRole('dialog')).getByText('Hẹn PV thứ 5')).toBeInTheDocument();
  });

  it('drawer Move to… also asks for a note', () => {
    renderBoard();
    fireEvent.click(card(names[2]));
    const drawer = screen.getByRole('dialog');
    fireEvent.click(within(drawer).getByRole('button', { name: /^Move to…/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Offer' }));
    expect(screen.getByRole('dialog', { name: 'Move to Offer' })).toBeInTheDocument();
  });

  describe('columns', () => {
    // A wide board (more than 7 columns) with a busy pipeline.
    const busy = () => {
      const cs = buildSeed().candidates;
      useStore.setState((s) => ({
        jobs: s.jobs.map((j) => (j.id === 'job-1' ? { ...j, pipeline: ['ai_screening', 'screening', 'interview', 'assessment', 'final_interview', 'offer'] } : j)),
        applications: [...s.applications, app('a4', cs[3].id, 'interview', 1), app('a5', cs[4].id, 'offer', 1)],
      }));
    };

    it('every column is open by default, even on a busy wide board, so all cards show', () => {
      busy();
      renderBoard();
      for (const id of ['column-new', 'column-ai_screening', 'column-assessment', 'column-hired', 'column-rejected']) {
        expect(screen.getByTestId(id)).not.toHaveClass('w-12');
      }
      expect(screen.queryByRole('button', { name: /^Expand / })).not.toBeInTheDocument();
    });

    it('default board: the 7 basic columns, all open when the pipeline is quiet', () => {
      renderBoard();
      const ids = screen.getAllByTestId(/^column-[a-z_0-9]+$/).map((el) => el.dataset.testid).filter((id) => !['column-header', 'column-count', 'column-sla', 'column-overdue'].includes(id!));
      expect(ids).toEqual(['column-new', 'column-screening', 'column-interview', 'column-final_interview', 'column-offer', 'column-hired', 'column-rejected']);
      expect(screen.getByTestId('column-rejected')).not.toHaveClass('w-12');
      expect(screen.getByTestId('column-offer')).not.toHaveClass('w-12');
    });

    it('a job can rename and reorder its columns, and add a custom one', () => {
      useStore.setState((s) => ({
        jobs: s.jobs.map((j) => (j.id === 'job-1'
          ? { ...j, pipeline: ['custom_1', 'screening', 'interview', 'offer'], stageNames: { custom_1: 'Phone call', screening: 'CV review' } }
          : j)),
      }));
      renderBoard();
      const ids = screen.getAllByTestId(/^column-[a-z_0-9]+$/).map((el) => el.dataset.testid).filter((id) => !['column-header', 'column-count', 'column-sla', 'column-overdue'].includes(id!));
      expect(ids.slice(0, 4)).toEqual(['column-new', 'column-custom_1', 'column-screening', 'column-interview']);
      expect(within(screen.getByTestId('column-custom_1')).getByText('Phone call')).toBeInTheDocument();
      expect(within(screen.getByTestId('column-screening')).getByText('CV review')).toBeInTheDocument();
      fireEvent.click(within(card(names[2])).getByRole('button', { name: 'Move to…' }));
      expect(screen.getByRole('menuitem', { name: 'Phone call' })).toBeInTheDocument();
    });

    it('hired column accepts a move', () => {
      busy();
      renderBoard();
      fireEvent.click(within(card(names[0])).getByRole('button', { name: 'Move to…' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Hired' }));
      fireEvent.click(within(screen.getByRole('dialog', { name: 'Move to Hired' })).getByRole('button', { name: 'Move' }));
      expect(stageOf('a1')).toBe('hired');
      expect(within(screen.getByTestId('column-hired')).getByTestId('column-count')).toHaveTextContent('1');
    });

    it('rejecting still requires a reason', () => {
      busy();
      renderBoard();
      expect(handleDrop('a1', 'rejected')).toBe('needs_note');
      fireEvent.click(within(card(names[0])).getByRole('button', { name: 'Move to…' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Rejected' }));
      const dialog = screen.getByRole('dialog', { name: 'Reject candidate' });
      expect(within(dialog).getByRole('button', { name: 'Reject' })).toBeDisabled();
    });
  });

  it('card shows one source label and no duplicate talent pool chip', () => {
    renderBoard();
    const c = within(card(names[1]));
    // The source sits in the card tooltip, not as a chip.
    expect(c.queryByText('Talent Pool')).not.toBeInTheDocument();
    expect(c.queryByText('From Talent Pool')).not.toBeInTheDocument();
    expect(c.getByText('1d')).toBeInTheDocument();
    expect(within(screen.getByTestId('column-screening')).getByTestId('column-count')).toHaveTextContent('2');
    expect(within(screen.getByTestId('column-new')).getByTestId('column-count')).toHaveTextContent('1');
  });

  it('overdue card has no left border, only a red days chip (just "4d", the SLA is in the tooltip)', () => {
    renderBoard();
    const late = card(names[0]);
    expect(late).not.toHaveClass('border-l-4');
    const chip = within(late).getByTestId('sla-card');
    expect(chip).toHaveTextContent(/^4d$/);
    expect(chip).toHaveClass('text-red-600');
    expect(chip).toHaveAttribute('title', expect.stringMatching(/3/));
    const fresh = card(names[1]);
    expect(within(fresh).getByTestId('sla-card')).not.toHaveClass('text-red-600');
  });

  it('renders empty state for a job with no applications', () => {
    renderBoard('job-2');
    expect(screen.getByText('No candidates in this pipeline yet')).toBeInTheDocument();
    expect(screen.queryByTestId('column-new')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add from Talent Pool/ })).not.toBeInTheDocument();
  });

  it('Escape closes the move dialog and leaves the stage unchanged', () => {
    renderBoard();
    fireEvent.click(within(card(names[0])).getByRole('button', { name: 'Move to…' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '1st Interview' }));
    expect(screen.getByRole('dialog', { name: 'Move to 1st Interview' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(stageOf('a1')).toBe('screening');
  });

  it('card days are localized', () => {
    useStore.setState((s) => ({ ui: { ...s.ui, lang: 'vi' } }));
    renderBoard();
    expect(within(card(names[1])).getByText('1n')).toBeInTheDocument();
  });

  it('column header shows the stage SLA and how many cards are past it (no share line)', () => {
    renderBoard();
    const sla = (stage: string) => within(screen.getByTestId(`column-${stage}`)).getByTestId('column-sla');
    // a1 sits 4 days in HR Screening (SLA 3), a2 only 1 day.
    expect(sla('screening')).toHaveTextContent('SLA 3d');
    expect(within(sla('screening')).getByTestId('column-overdue')).toHaveTextContent('1 late');
    expect(sla('new')).toHaveTextContent('SLA 2d');
    expect(within(sla('new')).queryByTestId('column-overdue')).toBeNull();
    // End columns have no SLA (the line stays empty so cards line up).
    expect(sla('hired')).toHaveTextContent('');
    expect(within(screen.getByTestId('column-screening')).queryByText('67%')).toBeNull();
  });

  it('a filter changes the card count but not the overdue number', () => {
    render(<MemoryRouter><Board job={job()} filter={{ text: names[1] }} /></MemoryRouter>);
    const col = within(screen.getByTestId('column-screening'));
    expect(col.getByTestId('column-count')).toHaveTextContent('1');
    expect(col.getByTestId('column-overdue')).toHaveTextContent('1 late');
  });

  it('Move to lists every column of the job in board order, AI Screening right after New', () => {
    useStore.setState((s) => ({ applications: [...s.applications, app('a9', s.candidates[5].id, 'ai_screening', 0)] }));
    renderBoard();
    const ids = screen.getAllByTestId(/^column-[a-z_0-9]+$/).map((el) => el.dataset.testid).filter((id) => !['column-header', 'column-count', 'column-sla', 'column-overdue'].includes(id!));
    expect(ids.slice(0, 3)).toEqual(['column-new', 'column-ai_screening', 'column-screening']);
    fireEvent.click(within(card(names[2])).getByRole('button', { name: 'Move to…' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(
      ['AI Screening', 'HR Screening', '1st Interview', '2nd Interview', 'Offer', 'Hired', 'Rejected'],
    );
  });

  it('Move to follows a job that runs AI Screening', () => {
    useStore.setState((s) => ({ jobs: s.jobs.map((j) => (j.id === 'job-1' ? { ...j, pipeline: ['ai_screening', 'screening', 'interview', 'offer'] } : j)) }));
    renderBoard();
    fireEvent.click(within(card(names[2])).getByRole('button', { name: 'Move to…' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['AI Screening', 'HR Screening', '1st Interview', 'Offer', 'Hired', 'Rejected']);
  });

  it('filter changes the column count', () => {
    render(<MemoryRouter><Board job={job()} filter={{ text: names[1] }} /></MemoryRouter>);
    expect(within(screen.getByTestId('column-screening')).getByTestId('column-count')).toHaveTextContent('1');
  });
});

describe('Board bulk actions and job pipeline config', () => {
  const bar = () => screen.getByRole('region', { name: 'Bulk actions' });

  it('select a whole column, then bulk move every card with one dialog', () => {
    renderBoard();
    fireEvent.click(screen.getByLabelText(`Select ${names[0]}`));
    fireEvent.click(screen.getByLabelText(`Select ${names[1]}`));
    expect(bar()).toHaveTextContent('2 selected');
    fireEvent.click(within(bar()).getByRole('button', { name: 'Move to…' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '1st Interview' }));
    const dialog = screen.getByRole('dialog', { name: 'Move to 1st Interview' });
    expect(dialog).toHaveTextContent('2 candidates');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect([stageOf('a1'), stageOf('a2'), stageOf('a3')]).toEqual(['interview', 'interview', 'new']);
    expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument();
  });

  it('bulk reject saves the category on every selected card', () => {
    renderBoard();
    fireEvent.click(screen.getByLabelText(`Select ${names[0]}`));
    fireEvent.click(screen.getByLabelText(`Select ${names[2]}`));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Reject' }));
    const dialog = screen.getByRole('dialog', { name: 'Reject candidate' });
    fireEvent.change(within(dialog).getByLabelText('Reason category'), { target: { value: 'filled' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    for (const id of ['a1', 'a3']) expect(useStore.getState().applications.find((a) => a.id === id)).toMatchObject({ stage: 'rejected', rejectedCode: 'filled' });
    expect(stageOf('a2')).toBe('screening');
  });

  it('a job that switches a round off hides its empty column but keeps occupied ones', () => {
    useStore.setState((s) => ({ jobs: s.jobs.map((j) => (j.id === 'job-1' ? { ...j, pipeline: ['interview', 'offer'] } : j)) }));
    renderBoard();
    expect(screen.queryByTestId('column-assessment')).not.toBeInTheDocument();
    expect(screen.queryByTestId('column-ai_screening')).not.toBeInTheDocument();
    // HR Screening is off but still holds a1/a2, so it stays.
    expect(screen.getByTestId('column-screening')).toBeInTheDocument();
    expect(screen.getByTestId('column-interview')).toBeInTheDocument();
  });
});

describe('round result on the card', () => {
  const failedHr = () => {
    const iv = {
      id: 'iv-hr', round: 'Phỏng vấn HR', stage: 'interview' as const, at: '2026-11-20T10:00', durationMin: 30, mode: 'phone' as const, place: '',
      interviewers: ['u-huy'], status: 'done' as const, scorecards: [], createdBy: 'u-thu',
      result: { outcome: 'fail' as const, by: 'u-huy', at: '2026-11-20T12:00:00.000Z' },
    };
    useStore.setState((s) => ({ applications: s.applications.map((a) => (a.id === 'a1' ? { ...a, interviews: [iv] } : a)) }));
  };

  it('shows the latest round result as a small chip (app mode)', () => {
    failedHr();
    renderBoard();
    const chip = within(card(names[0])).getByTestId('round-chip');
    expect(chip).toHaveTextContent('Not passed');
    expect(chip).toHaveAttribute('title', '1st Interview: Not passed');
    // Cards without a result have no chip.
    expect(within(card(names[1])).queryByTestId('round-chip')).toBeNull();
  });

  it('is hidden in the mockup fixture', () => {
    failedHr();
    window.history.pushState({}, '', '/?fixture=mockup');
    try {
      renderBoard();
      expect(within(card(names[0])).queryByTestId('round-chip')).toBeNull();
    } finally {
      window.history.pushState({}, '', '/');
    }
  });
});
