import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildSeed } from '../../data/seed';
import { useStore } from '../../store/store';
import { RoundPassRates } from './RoundPassRates';

beforeEach(() => {
  useStore.setState({ ...buildSeed() });
});

describe('Dashboard: pass rate per round', () => {
  it('shows standard rounds across jobs, and a job’s own rounds and names once picked', () => {
    // job-8 renamed one of its columns: its own name shows once the job is picked.
    useStore.setState((s) => ({ jobs: s.jobs.map((j) => (j.id === 'job-8' ? { ...j, stageNames: { ...j.stageNames, interview: 'Coding interview' } } : j)) }));
    const { applications, jobs } = useStore.getState();
    render(<RoundPassRates applications={applications} jobs={jobs} />);
    const panel = screen.getByTestId('dashboard-pass-rates');
    expect(within(panel).getByTestId('pass-rate-interview')).toHaveTextContent('Technical Interview');
    expect(within(panel).getByTestId('pass-rate-assessment')).toHaveTextContent('Assessment');
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Job for pass rates' }), { target: { value: 'job-8' } });
    const test = within(panel).getByTestId('pass-rate-assessment');
    expect(test).toHaveTextContent('Assessment');
    // job-8's seeded applicants: tests passed, so some reached the technical round and the share is shown.
    expect(test).toHaveTextContent(/\d+%/);
    expect(test).toHaveTextContent(/Passed/);
    expect(within(panel).getByTestId('pass-rate-interview')).toHaveTextContent('Coding interview');
  });
});
