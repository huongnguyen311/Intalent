import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildSeed } from '../../data/seed';
import { CAREERS_ACTOR } from '../../domain/sources';
import { useStore } from '../../store/store';
import { ActivityHistory } from '../candidates/ActivityHistory';
import { AuditLogPage } from './AuditLogPage';

const at = '2026-11-20T09:00:00.000Z';

beforeEach(() => {
  const seed = buildSeed();
  const c = seed.candidates[0].id;
  useStore.setState({
    ...seed,
    jobs: seed.jobs.map((j) => (j.id === 'job-1' ? { ...j, stageNames: { final_interview: 'Panel' } } : j)),
    activities: [
      { type: 'stage_changed', candidateId: c, jobId: 'job-1', by: 'u-thu', at, detail: 'Moved to screening' },
      { type: 'stage_changed', candidateId: c, jobId: 'job-1', by: 'u-thu', at, detail: 'interview to final_interview' },
      { type: 'stage_changed', candidateId: c, jobId: 'job-1', by: 'u-thu', at, detail: 'final_interview to rejected [salary]: too high' },
    ],
  });
});

describe('stage names in activity logs (#19)', () => {
  it('the audit log shows UI stage names, the job\'s own names first, never raw ids', () => {
    render(<MemoryRouter><AuditLogPage /></MemoryRouter>);
    expect(screen.getByText('Moved to Screening')).toBeInTheDocument();
    expect(screen.getByText('Technical Interview → Panel')).toBeInTheDocument();
    expect(screen.getByText('Panel → Rejected [Salary expectation too high]: too high', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(/final_interview|Moved to screening/)).toBeNull();
  });

  it('search finds a row by its displayed stage name', () => {
    render(<MemoryRouter><AuditLogPage /></MemoryRouter>);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search details' }), { target: { value: 'to screening' } });
    expect(screen.getAllByTestId('audit-row')).toHaveLength(1);
  });

  it('the candidate activity timeline uses the same names, in Vietnamese too', () => {
    useStore.setState((s) => ({ ui: { ...s.ui, lang: 'vi' } }));
    render(<MemoryRouter><ActivityHistory candidateId={useStore.getState().candidates[0].id} /></MemoryRouter>);
    expect(screen.queryByText(/screening|interview/)).toBeNull();
    expect(screen.getByText('Phỏng vấn chuyên môn → Panel')).toBeInTheDocument();
  });
});

describe('audit log in Vietnamese', () => {
  it('shows action types and the careers-site actor in Vietnamese', () => {
    const c = useStore.getState().candidates[0].id;
    useStore.setState((s) => ({
      ui: { ...s.ui, lang: 'vi' },
      activities: [{ type: 'added_to_pipeline', candidateId: c, jobId: 'job-1', by: CAREERS_ACTOR, at, detail: 'Added to pipeline via careers (Careers page)' }],
    }));
    render(<MemoryRouter><AuditLogPage /></MemoryRouter>);
    const row = screen.getByTestId('audit-row');
    expect(row).toHaveTextContent('Thêm vào pipeline');
    expect(row).not.toHaveTextContent('added to pipeline');
    expect(row).not.toHaveTextContent('Careers site');
    expect(row).toHaveTextContent('Trang tuyển dụng');
  });
});
