import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../../data/seed';
import type { Stage } from '../../domain/types';
import { useStore } from '../../store/store';
import { PipelineConfigDrawer } from './PipelineConfigDrawer';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

beforeEach(() => {
  useStore.setState({ ...buildSeed() });
});

const job = () => useStore.getState().jobs.find((j) => j.id === 'job-1')!;
const open = () => render(<PipelineConfigDrawer job={job()} open onClose={() => {}} />);
const rows = () => screen.getAllByTestId(/^col-/).map((el) => el.dataset.testid);

describe('PipelineConfigDrawer columns', () => {
  it('starts with the 8 InApps columns', () => {
    open();
    expect(rows()).toEqual(['col-new', 'col-screening', 'col-assessment', 'col-interview', 'col-final_interview', 'col-offer', 'col-hired', 'col-rejected']);
  });

  const setPipeline = (pipeline: Stage[]) => useStore.setState((s) => ({ jobs: s.jobs.map((j) => (j.id === 'job-1' ? { ...j, pipeline } : j)) }));
  const addMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Add column' }));
    return screen.getAllByRole('menuitem').map((el) => el.textContent);
  };

  it('Add column offers only the standard rounds the job lacks: never AI Screening, Withdrawn or a custom column', () => {
    // A job that already runs every standard round has nothing to add.
    open();
    expect(screen.queryByRole('button', { name: 'Add column' })).not.toBeInTheDocument();
  });

  it('Add column offers Assessment back once a job dropped it, and never AI Screening', () => {
    setPipeline(['screening', 'interview', 'final_interview', 'offer']);
    const { unmount } = open();
    expect(addMenu()).toEqual(['Assessment']);
    unmount();
    setPipeline(['interview', 'offer', 'custom_1', 'withdrawn']);
    open();
    expect(addMenu()).toEqual(['Screening', 'Assessment', 'Manager Interview']);
  });

  it('adds a column before Offer, renames, reorders and removes columns, then saves', () => {
    setPipeline(['screening', 'interview', 'final_interview', 'offer']);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Add column' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Assessment' }));
    expect(rows()).toEqual(['col-new', 'col-screening', 'col-interview', 'col-final_interview', 'col-assessment', 'col-offer', 'col-hired', 'col-rejected']);
    fireEvent.change(within(screen.getByTestId('col-screening')).getByRole('textbox'), { target: { value: 'CV review' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move Assessment left' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Manager Interview' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(job().pipeline).toEqual(['screening', 'interview', 'assessment', 'offer']);
    expect(job().stageNames).toEqual({ screening: 'CV review' });
  });

  it('New, Hired and Rejected cannot be removed', () => {
    open();
    for (const s of ['Applied', 'Hired', 'Rejected']) expect(screen.queryByRole('button', { name: `Remove ${s}` })).not.toBeInTheDocument();
  });
});
