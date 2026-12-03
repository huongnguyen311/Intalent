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
    const { applications, jobs } = useStore.getState();
    render(<RoundPassRates applications={applications} jobs={jobs} />);
    const panel = screen.getByTestId('dashboard-pass-rates');
    expect(within(panel).getByTestId('pass-rate-interview')).toHaveTextContent('1st Interview');
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Job for pass rates' }), { target: { value: 'job-8' } });
    const hr = within(panel).getByTestId('pass-rate-interview');
    expect(hr).toHaveTextContent('HR interview');
    // job-8's seeded applicants: HR rounds passed, so some reached the test round and the share is shown.
    expect(hr).toHaveTextContent(/\d+%/);
    expect(within(panel).getByTestId('pass-rate-assessment')).toHaveTextContent(/Passed/);
  });
});
