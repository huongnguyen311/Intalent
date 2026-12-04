import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../../components/Toast';
import { buildSeed, SEED_BASE_TIME } from '../../data/seed';
import { copySetup, defaultPipelineOf, initialDefaultPipeline, pipelineSetupOf, sameSetup, strandedBy } from '../../domain/defaultPipeline';
import { can } from '../../domain/permissions';
import { jobStageLabel, jobStages } from '../../domain/pipelineConfig';
import { INAPPS_PIPELINE } from '../../domain/rounds';
import type { Job } from '../../domain/types';
import { PERSIST_KEY, PERSIST_VERSION, pickData } from '../../store/persist';
import { signInAs } from '../../store/session';
import { createDemoStore, useStore } from '../../store/store';
import { JobEditorPage } from '../jobs/JobEditorPage';
import { PipelineConfigDrawer } from './PipelineConfigDrawer';
import { PipelinePage } from './PipelinePage';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

const s = () => useStore.getState();
const job = (id: string) => s().jobs.find((j) => j.id === id)!;
const esc = (x: string) => new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

const renderPipeline = () =>
  render(
    <MemoryRouter initialEntries={['/pipeline']}>
      <Routes>
        <Route path="/pipeline" element={<PipelinePage />} />
        <Route path="/pipeline/:jobId" element={<PipelinePage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.mocked(toast).mockClear();
  const seed = buildSeed();
  useStore.setState({ ...seed, activities: [], ui: { ...seed.ui, lang: 'en', actingAs: undefined } });
});

describe('default pipeline (domain)', () => {
  it('starts as the InApps process with standard SLA, no rules and the standard stage emails', () => {
    const def = initialDefaultPipeline();
    expect(def.pipeline).toEqual(INAPPS_PIPELINE);
    expect(def.automations).toEqual([]);
    expect(def.stageEmails).toEqual({});
    expect(def.stageSla).toMatchObject({ new: 2, screening: 5, interview: 7, assessment: 5, final_interview: 5, offer: 5 });
    expect(INAPPS_PIPELINE).toEqual(['screening', 'assessment', 'interview', 'final_interview', 'offer']);
    expect(INAPPS_PIPELINE.map((st) => jobStageLabel(def, st, 'vi'))).toEqual(['Sàng lọc hồ sơ', 'Bài test', 'Phỏng vấn chuyên môn', 'Phỏng vấn quản lý', 'Offer']);
    expect(INAPPS_PIPELINE.map((st) => jobStageLabel(def, st, 'en'))).toEqual(['Screening', 'Assessment', 'Technical Interview', 'Manager Interview', 'Offer']);
    expect(s().defaultPipeline).toEqual(def);
    expect(jobStages(def)).toEqual(['new', ...INAPPS_PIPELINE, 'hired', 'rejected']);
  });

  it('sameSetup treats InApps names in either language and off-board SLA as equal', () => {
    const def = initialDefaultPipeline();
    const en = { ...def, stageNames: { screening: 'Screening', interview: 'Technical Interview', assessment: 'Assessment', final_interview: 'Manager Interview' } };
    expect(sameSetup(en, def)).toBe(true);
    // No stored names: the standard labels are the InApps names.
    expect(sameSetup({ ...def, stageNames: {} }, def)).toBe(true);
    expect(sameSetup({ ...def, stageSla: { ...def.stageSla, custom_1: 9 } }, def)).toBe(true);
    expect(sameSetup({ ...def, stageSla: { ...def.stageSla, screening: 9 } }, def)).toBe(false);
    expect(sameSetup({ ...def, stageEmails: { offer: { template: '', mode: 'ask' } } }, def)).toBe(false);
    // A seeded job runs the default as is; job-9 shortened its offer SLA.
    expect(sameSetup(job('job-1'), def)).toBe(true);
    expect(sameSetup(job('job-9'), def)).toBe(false);
    expect(sameSetup({ ...def, pipeline: ['screening', 'interview', 'final_interview', 'offer'] }, def)).toBe(false);
  });

  it('only Super Admin and Recruitment Lead may edit the default', () => {
    expect(can({ role: 'Super Admin' }, 'pipeline.default')).toBe(true);
    expect(can({ role: 'Recruitment Lead' }, 'pipeline.default')).toBe(true);
    for (const role of ['Recruiter', 'Hiring Manager', 'Interviewer', 'Candidate']) expect(can({ role }, 'pipeline.default')).toBe(false);
  });
});

describe('All jobs picker', () => {
  const openPicker = () => {
    renderPipeline();
    fireEvent.click(screen.getByRole('button', { name: /Pipeline settings/ }));
    return screen.getByRole('dialog', { name: 'Choose a job to configure' });
  };

  it('offers the default pipeline first to Super Admin and Lead, and opens its settings', () => {
    signInAs('u-hoa');
    const picker = openPicker();
    const entries = within(picker).getAllByRole('button').filter((b) => b.closest('li'));
    expect(entries[0]).toHaveTextContent('All jobs (default pipeline)');
    fireEvent.click(entries[0]);
    const drawer = screen.getByRole('dialog', { name: 'Default pipeline' });
    expect(within(drawer).getAllByTestId(/^col-/).map((el) => el.dataset.testid)).toEqual(['col-new', ...INAPPS_PIPELINE.map((st) => `col-${st}`), 'col-hired', 'col-rejected']);
    expect(within(drawer).getByLabelText('Name of Screening')).toHaveValue('Screening');
    // The job-only controls are not offered on the default.
    expect(within(drawer).queryByRole('button', { name: 'Use default pipeline' })).toBeNull();
  });

  it('Super Admin sees the entry too', () => {
    expect(within(openPicker()).getByRole('button', { name: /All jobs \(default pipeline\)/ })).toBeInTheDocument();
  });

  it('Recruiters only get their own jobs', () => {
    signInAs('u-tien');
    const picker = openPicker();
    expect(within(picker).queryByRole('button', { name: /default pipeline/ })).toBeNull();
    expect(within(picker).getAllByRole('button').filter((b) => b.closest('li')).length).toBeGreaterThan(0);
  });
});

describe('editing the default and applying it to jobs', () => {
  const setJob = (id: string, patch: Partial<Job>) => useStore.setState((st) => ({ jobs: st.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) }));

  beforeEach(() => {
    // job-1 stays on an older save's standard columns (differs from the default, but nobody customized it); job-2 runs
    // the default; HR customized job-3 with its own column (Phone call, which still holds a card).
    setJob('job-1', { pipeline: ['screening', 'interview', 'final_interview', 'offer'] });
    setJob('job-2', copySetup(initialDefaultPipeline()));
    setJob('job-3', { pipeline: ['screening', 'custom_1', 'interview', 'final_interview', 'offer'], stageNames: { custom_1: 'Phone call' }, pipelineCustomized: true });
    const app = s().applications.find((a) => a.jobId === 'job-3')!;
    useStore.setState((st) => ({ applications: st.applications.map((a) => (a.id === app.id ? { ...a, stage: 'custom_1' } : a)) }));
  });

  const editAndSave = () => {
    render(<PipelineConfigDrawer open onClose={() => {}} />);
    const drawer = screen.getByRole('dialog', { name: 'Default pipeline' });
    fireEvent.change(within(drawer).getByLabelText('SLA days for Screening'), { target: { value: '9' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save settings' }));
    return screen.getByRole('dialog', { name: 'Apply to jobs' });
  };
  const box = (dialog: HTMLElement, id: string) => within(within(dialog).getByTestId(`apply-${id}`)).getByRole('checkbox') as HTMLInputElement;

  it('pre-ticks every job not customized on purpose; customized jobs are flagged, unticked and tickable', () => {
    const dialog = editAndSave();
    expect(sameSetup(job('job-1'), initialDefaultPipeline())).toBe(false);
    expect(box(dialog, 'job-1').checked).toBe(true);
    expect(box(dialog, 'job-2').checked).toBe(true);
    expect(box(dialog, 'job-3').checked).toBe(false);
    expect(within(within(dialog).getByTestId('apply-job-3')).getByText('Customized')).toBeInTheDocument();
    expect(within(within(dialog).getByTestId('apply-job-1')).queryByText('Customized')).toBeNull();
    // The seed's own customized example (job-9); job-8 runs the default as is.
    expect(within(within(dialog).getByTestId('apply-job-9')).getByText('Customized')).toBeInTheDocument();
    expect(box(dialog, 'job-9').checked).toBe(false);
    expect(box(dialog, 'job-8').checked).toBe(true);
    // Dropping Phone call would strand a card there: warned, and the column stays until emptied.
    expect(within(dialog).getByTestId('apply-job-3')).toHaveTextContent(/Phone call \(1\) still have candidates/);
    expect(within(dialog).getByTestId('apply-job-3')).toHaveTextContent(/stay until empty/);
    const plain = s().jobs.filter((j) => j.status !== 'closed' && !j.pipelineCustomized).length;
    expect(within(dialog).getByRole('button', { name: `Apply to ${plain} jobs` })).toBeInTheDocument();
    fireEvent.click(box(dialog, 'job-3'));
    expect(box(dialog, 'job-3').checked).toBe(true);
    expect(within(dialog).getByRole('button', { name: `Apply to ${plain + 1} jobs` })).toBeInTheDocument();
    // Closed jobs are not listed.
    for (const j of s().jobs.filter((x) => x.status === 'closed')) expect(within(dialog).queryByTestId(`apply-${j.id}`)).toBeNull();
  });

  it('"Include customized jobs" ticks and unticks every customized job', () => {
    const dialog = editAndSave();
    const customized = s().jobs.filter((j) => j.status !== 'closed' && j.pipelineCustomized);
    expect(customized.length).toBeGreaterThan(1);
    const include = within(dialog).getByRole('checkbox', { name: 'Include customized jobs' });
    fireEvent.click(include);
    for (const j of customized) expect(box(dialog, j.id).checked).toBe(true);
    expect(box(dialog, 'job-1').checked).toBe(true);
    fireEvent.click(include);
    for (const j of customized) expect(box(dialog, j.id).checked).toBe(false);
    expect(box(dialog, 'job-1').checked).toBe(true);
  });

  it('applies the new default to the ticked jobs only, clears their customized marker and toasts the count', () => {
    const before2 = pipelineSetupOf(job('job-2'));
    const before9 = pipelineSetupOf(job('job-9'));
    const dialog = editAndSave();
    fireEvent.click(box(dialog, 'job-2'));
    fireEvent.click(box(dialog, 'job-3'));
    const ticked = s().jobs.filter((j) => j.status !== 'closed' && !j.pipelineCustomized && j.id !== 'job-2').map((j) => j.id).concat('job-3');
    fireEvent.click(within(dialog).getByRole('button', { name: `Apply to ${ticked.length} jobs` }));
    const def = defaultPipelineOf(s());
    expect(def.stageSla.screening).toBe(9);
    expect(def.pipeline).toEqual(INAPPS_PIPELINE);
    for (const id of ticked) {
      expect(job(id).stageSla.screening).toBe(9);
      expect(sameSetup(job(id), def)).toBe(true);
      expect(job(id).pipelineCustomized).toBeFalsy();
    }
    expect(pipelineSetupOf(job('job-2'))).toEqual(before2);
    expect(pipelineSetupOf(job('job-9'))).toEqual(before9);
    expect(job('job-9').pipelineCustomized).toBe(true);
    // The stranded card keeps its column on the board.
    expect(jobStages(job('job-3'), s().applications.filter((a) => a.jobId === 'job-3'))).toContain('custom_1');
    expect(toast).toHaveBeenCalledWith(`Default pipeline saved and applied to ${ticked.length} jobs.`);
    expect(s().activities.some((a) => a.type === 'settings_updated' && a.detail.startsWith('Default pipeline'))).toBe(true);
  });

  it('"Save default only" leaves every job alone', () => {
    const jobsBefore = s().jobs.map(pipelineSetupOf);
    const dialog = editAndSave();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save default only' }));
    expect(defaultPipelineOf(s()).stageSla.screening).toBe(9);
    expect(s().jobs.map(pipelineSetupOf)).toEqual(jobsBefore);
    expect(toast).toHaveBeenCalledWith('Default pipeline saved.');
  });

  it('closing the apply step goes back to editing without saving', () => {
    const dialog = editAndSave();
    fireEvent.click(within(dialog).getByRole('button', { name: /close/i }));
    expect(screen.queryByRole('dialog', { name: 'Apply to jobs' })).toBeNull();
    expect(defaultPipelineOf(s())).toEqual(initialDefaultPipeline());
  });
});

describe('jobs and the default', () => {
  it('a new job starts from the stored default pipeline', () => {
    const def = { ...initialDefaultPipeline(), pipeline: ['screening', 'interview', 'offer'] as Job['pipeline'] & object, stageSla: { new: 1, screening: 3, interview: 4, offer: 2 } };
    useStore.setState({ defaultPipeline: def });
    render(
      <MemoryRouter initialEntries={['/jobs/new?fromJd=jd-2026-002']}>
        <Routes>
          <Route path="/jobs/new" element={<JobEditorPage mode="create" />} />
          <Route path="*" element={<div>elsewhere</div>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'Engineering' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    const created = s().jobs[0];
    expect(created.jdId).toBe('jd-2026-002');
    expect(created.pipeline).toEqual(['screening', 'interview', 'offer']);
    expect(created.stageSla).toEqual(def.stageSla);
    expect(created.pipelineCustomized).toBeFalsy();
    expect(sameSetup(created, def)).toBe(true);
  });

  it('only job-9 starts customized in the seed (its own offer SLA); every other seeded job runs the default as is', () => {
    expect(s().jobs.filter((j) => j.pipelineCustomized).map((j) => j.id)).toEqual(['job-9']);
    const def = defaultPipelineOf(s());
    expect(s().jobs.filter((j) => !sameSetup(j, def)).map((j) => j.id)).toEqual(['job-9']);
  });

  it('saving a job\'s settings with a change marks it customized; a save without changes does not', () => {
    const open = () => {
      const view = render(<PipelineConfigDrawer job={job('job-1')} open onClose={() => {}} />);
      return { drawer: screen.getByRole('dialog', { name: esc(job('job-1').title) }), view };
    };
    let { drawer, view } = open();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save settings' }));
    expect(job('job-1').pipelineCustomized).toBeFalsy();
    view.unmount();
    ({ drawer, view } = open());
    fireEvent.change(within(drawer).getByLabelText('SLA days for Applied'), { target: { value: '6' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save settings' }));
    expect(job('job-1').pipelineCustomized).toBe(true);
  });

  it('saving the InApps process on a job marks it customized', () => {
    // A job on other columns (an older save's standard ones), so the template changes something.
    useStore.setState((st) => ({ jobs: st.jobs.map((x) => (x.id === 'job-1' ? { ...x, pipeline: ['screening', 'interview', 'final_interview', 'offer'] } : x)) }));
    const j = job('job-1');
    render(<PipelineConfigDrawer job={j} open onClose={() => {}} />);
    const drawer = screen.getByRole('dialog', { name: esc(j.title) });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Apply InApps process' }));
    fireEvent.click(within(within(drawer).getByRole('alert')).getByRole('button', { name: 'Apply' }));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save settings' }));
    expect(job('job-1').pipelineCustomized).toBe(true);
  });

  it('"Use default pipeline" resets a job to the workspace default and clears its customized marker', () => {
    useStore.setState((st) => ({ jobs: st.jobs.map((x) => (x.id === 'job-1' ? { ...x, pipeline: ['screening', 'interview', 'final_interview', 'offer'], pipelineCustomized: true } : x)) }));
    const j = job('job-1');
    expect(sameSetup(j, defaultPipelineOf(s()))).toBe(false);
    render(<PipelineConfigDrawer job={j} open onClose={() => {}} />);
    const drawer = screen.getByRole('dialog', { name: esc(j.title) });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Use default pipeline' }));
    const confirm = within(drawer).getByRole('alert');
    expect(confirm).toHaveTextContent('Screening → Assessment → Technical Interview → Manager Interview → Offer');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Apply' }));
    expect(within(drawer).getAllByTestId(/^col-/).map((el) => el.dataset.testid)).toEqual(['col-new', ...INAPPS_PIPELINE.map((st) => `col-${st}`), 'col-hired', 'col-rejected']);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save settings' }));
    expect(sameSetup(job('job-1'), defaultPipelineOf(s()))).toBe(true);
    expect(job('job-1').pipelineCustomized).toBeFalsy();
    // "Apply InApps process" is still there.
    expect(within(drawer).getByRole('button', { name: 'Apply InApps process' })).toBeInTheDocument();
  });

  it('strandedBy lists only dropped columns that still hold cards', () => {
    const j = { id: 'x', pipeline: ['screening', 'custom_2', 'custom_1', 'offer'] as Job['pipeline'] };
    expect(strandedBy(j, initialDefaultPipeline(), [{ jobId: 'x', stage: 'custom_1' }, { jobId: 'x', stage: 'screening' }, { jobId: 'y', stage: 'custom_1' }])).toEqual([{ stage: 'custom_1', n: 1 }]);
    expect(strandedBy(j, initialDefaultPipeline(), [{ jobId: 'x', stage: 'screening' }])).toEqual([]);
  });
});

describe('persistence', () => {
  const memoryStorage = (initial: Record<string, string>): Storage => {
    const m = new Map(Object.entries(initial));
    return {
      get length() { return m.size; },
      clear: () => m.clear(),
      getItem: (k) => m.get(k) ?? null,
      key: (i) => Array.from(m.keys())[i] ?? null,
      removeItem: (k) => void m.delete(k),
      setItem: (k, v) => void m.set(k, v),
    };
  };

  it('an old save without a default pipeline gets the initial one; a saved default survives reload', () => {
    const seed = buildSeed(undefined, SEED_BASE_TIME);
    const { defaultPipeline: _omit, ...old } = pickData(seed);
    void _omit;
    const loaded = createDemoStore(memoryStorage({ [PERSIST_KEY]: JSON.stringify({ version: PERSIST_VERSION, state: old }) })).getState();
    expect(loaded.defaultPipeline).toEqual(initialDefaultPipeline());

    const custom = { ...initialDefaultPipeline(), stageSla: { new: 4 } };
    const saved = createDemoStore(memoryStorage({ [PERSIST_KEY]: JSON.stringify({ version: PERSIST_VERSION, state: { ...old, defaultPipeline: custom } }) })).getState();
    expect(saved.defaultPipeline).toEqual(custom);
    // Jobs in an old save carry no marker: none counts as customized.
    const oldJobs = old.jobs.map(({ pipelineCustomized: _c, ...j }) => { void _c; return j; });
    const fromOld = createDemoStore(memoryStorage({ [PERSIST_KEY]: JSON.stringify({ version: PERSIST_VERSION, state: { ...old, jobs: oldJobs } }) })).getState();
    expect(fromOld.jobs.some((j) => j.pipelineCustomized)).toBe(false);
    expect(pickData(saved).defaultPipeline).toEqual(custom);
  });
});
