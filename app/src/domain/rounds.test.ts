import { describe, expect, it } from 'vitest';
import { jobStageLabel } from './pipelineConfig';
import {
  canChangeRoundResult, canSetRoundResult, defaultRoundStage, INAPPS_PIPELINE, inappsProcess, interviewStagesOf, isBefore, nextStageOf,
  passRateReport, resultConflict, roundLabel, stageConversion, usesInappsProcess,
} from './rounds';
import type { Application, Interview, Stage } from './types';

const inapps = { ...inappsProcess('vi'), id: 'j-in' };
const plain = { id: 'j-plain', pipeline: undefined };

describe('InApps process template', () => {
  it('maps the rounds onto standard stage keys with per-job names', () => {
    expect(inapps.pipeline).toEqual(['screening', 'assessment', 'interview', 'final_interview', 'offer']);
    expect(usesInappsProcess(inapps)).toBe(true);
    expect(usesInappsProcess(plain)).toBe(false);
    expect(jobStageLabel(inapps, 'screening', 'vi')).toBe('Sàng lọc hồ sơ');
    // The template's own names follow the UI language (applied in Vietnamese, read in English).
    expect(jobStageLabel(inapps, 'interview', 'en')).toBe('Technical Interview');
    expect(jobStageLabel(inapps, 'final_interview', 'vi')).toBe('Phỏng vấn quản lý');
    // The English template names, and a job keeps Withdrawn when it had it.
    expect(inappsProcess('en').stageNames.assessment).toBe('Assessment');
    // The template names are the standard labels word for word, in both languages.
    for (const lang of ['en', 'vi'] as const) {
      for (const st of INAPPS_PIPELINE) expect(jobStageLabel(inappsProcess(lang), st, lang)).toBe(jobStageLabel(plain as never, st, lang));
    }
    expect(inappsProcess('vi', { pipeline: ['screening', 'withdrawn'] }).pipeline).toEqual([...INAPPS_PIPELINE, 'withdrawn']);
  });

  it('label override: a standard stage takes the job name, other jobs keep the standard label', () => {
    expect(jobStageLabel({ stageNames: { interview: 'HR call' } }, 'interview', 'en')).toBe('HR call');
    expect(jobStageLabel(plain as never, 'interview', 'en')).toBe('Technical Interview');
    expect(roundLabel({ round: 'Vòng 1', stage: 'interview' }, inapps, 'vi')).toBe('Phỏng vấn chuyên môn');
    // Older rounds without a stage keep their free text; the seed's legacy English names show in the UI language.
    expect(roundLabel({ round: 'Culture fit' }, inapps, 'vi')).toBe('Culture fit');
    expect(roundLabel({ round: 'Technical interview' }, inapps, 'vi')).toBe('Phỏng vấn kỹ thuật');
    expect(roundLabel({ round: 'Final interview' }, inapps, 'vi')).toBe('Phỏng vấn cuối');
    expect(roundLabel({ round: 'Technical interview' }, inapps, 'en')).toBe('Technical interview');
  });
});

describe('round picked from the pipeline', () => {
  it('lists the interview columns in the job order', () => {
    expect(interviewStagesOf(inapps)).toEqual(['assessment', 'interview', 'final_interview']);
    // A job that never configured its columns runs the same (default) process.
    expect(interviewStagesOf(plain)).toEqual(['assessment', 'interview', 'final_interview']);
    expect(interviewStagesOf({ pipeline: ['screening', 'interview', 'final_interview', 'offer'] })).toEqual(['interview', 'final_interview']);
  });

  it('defaults to the card stage when it is a round, else the next round after it', () => {
    expect(defaultRoundStage(inapps, 'assessment')).toBe('assessment');
    expect(defaultRoundStage(inapps, 'screening')).toBe('assessment');
    expect(defaultRoundStage(inapps, 'new')).toBe('assessment');
    expect(defaultRoundStage(inapps, 'interview')).toBe('interview');
    expect(defaultRoundStage(inapps, 'offer')).toBeUndefined();
    expect(defaultRoundStage(inapps, 'rejected')).toBeUndefined();
    // A job that runs its rounds in another order follows that order.
    const reordered = { pipeline: ['final_interview', 'screening', 'interview', 'offer'] as Stage[] };
    expect(defaultRoundStage(reordered, 'screening')).toBe('interview');
  });

  it('finds the next column and compares positions in the job order', () => {
    expect(nextStageOf(inapps, 'screening')).toBe('assessment');
    expect(nextStageOf(inapps, 'assessment')).toBe('interview');
    expect(nextStageOf(inapps, 'interview')).toBe('final_interview');
    expect(nextStageOf(inapps, 'final_interview')).toBe('offer');
    expect(nextStageOf(inapps, 'hired')).toBeUndefined();
    expect(isBefore(inapps, 'screening', 'final_interview')).toBe(true);
    expect(isBefore(inapps, 'offer', 'interview')).toBe(false);
    expect(isBefore(inapps, 'assessment', 'interview')).toBe(true);
    expect(isBefore(inapps, 'interview', 'assessment')).toBe(false);
  });
});

describe('round result permission', () => {
  const iv = (status: Interview['status'], cards = 0) => ({ status, scorecards: Array.from({ length: cards }, () => ({}) as never) });
  it('needs pipeline.move and a round that ran or has a scorecard', () => {
    expect(canSetRoundResult({ role: 'Recruiter' }, iv('done'))).toBe(true);
    expect(canSetRoundResult({ role: 'Recruitment Lead' }, iv('scheduled', 1))).toBe(true);
    expect(canSetRoundResult({ role: 'Hiring Manager' }, iv('done'))).toBe(true);
    expect(canSetRoundResult({ role: 'Recruiter' }, iv('scheduled'))).toBe(false);
    expect(canSetRoundResult({ role: 'Recruiter' }, iv('cancelled', 2))).toBe(false);
    expect(canSetRoundResult({ role: 'Interviewer' }, iv('done', 1))).toBe(false);
  });

  it('a result is changed by whoever recorded it, or a Lead / Super Admin', () => {
    const done = { status: 'done' as const, result: { outcome: 'pass' as const, by: 'u-1', at: '' } };
    expect(canChangeRoundResult({ id: 'u-1', role: 'Recruiter' }, done)).toBe(true);
    expect(canChangeRoundResult({ id: 'u-1', role: 'Hiring Manager' }, done)).toBe(true);
    expect(canChangeRoundResult({ id: 'u-2', role: 'Recruiter' }, done)).toBe(false);
    expect(canChangeRoundResult({ id: 'u-2', role: 'Recruitment Lead' }, done)).toBe(true);
    expect(canChangeRoundResult({ id: 'u-2', role: 'Super Admin' }, done)).toBe(true);
    expect(canChangeRoundResult({ id: 'u-1', role: 'Interviewer' }, done)).toBe(false);
    expect(canChangeRoundResult({ id: 'u-2', role: 'Super Admin' }, { status: 'done' })).toBe(false);
  });

  it('flags a card that disagrees with the changed result', () => {
    expect(resultConflict('final_interview', 'fail')).toBe('active');
    expect(resultConflict('rejected', 'fail')).toBeUndefined();
    expect(resultConflict('rejected', 'pass')).toBe('rejected');
    expect(resultConflict('offer', 'pass')).toBeUndefined();
    expect(resultConflict('rejected', undefined)).toBeUndefined();
  });
});

describe('pass rate per round', () => {
  type A = Pick<Application, 'jobId' | 'addedAt' | 'stage' | 'history' | 'interviews'>;
  const app = (jobId: string, path: Stage[], addedAt = '2026-11-10T00:00:00Z', interviews: Interview[] = []): A => ({
    jobId, addedAt, stage: path[path.length - 1], history: path.map((stage) => ({ stage, at: addedAt, by: 'u' })), interviews,
  });
  const result = (stage: Stage, outcome: 'pass' | 'fail'): Interview => ({
    id: `${stage}-${outcome}`, round: stage, stage, at: '2026-11-11T10:00', durationMin: 60, mode: 'online', place: '', interviewers: ['u'],
    status: 'done', scorecards: [], createdBy: 'u', result: { outcome, by: 'u', at: '2026-11-11T12:00:00Z' },
  });

  it('counts who reached each stage and the share that went on', () => {
    const order: Stage[] = ['new', 'screening', 'interview', 'offer', 'hired'];
    const rows = stageConversion([
      app('j', ['new']),
      app('j', ['new', 'screening']),
      app('j', ['new', 'screening', 'interview', 'rejected'], undefined, [result('interview', 'fail')]),
      app('j', ['new', 'screening', 'interview', 'offer'], undefined, [result('interview', 'pass')]),
      // Skipping a stage counts as passing through it.
      app('j', ['new', 'hired']),
    ], order);
    expect(rows.map((r) => [r.stage, r.reached, r.next, r.rate])).toEqual([
      ['new', 5, 4, 80],
      ['screening', 4, 3, 75],
      ['interview', 3, 2, 67],
      ['offer', 2, 1, 50],
      ['hired', 1, undefined, undefined],
    ]);
    expect(rows.find((r) => r.stage === 'interview')).toMatchObject({ pass: 1, fail: 1 });
  });

  it('uses the job columns for one job and the standard stages across jobs, within the period', () => {
    const jobs = [{ id: 'j-in', pipeline: inapps.pipeline }, { id: 'j-plain', pipeline: undefined }];
    const apps = [
      app('j-in', ['new', 'screening', 'assessment', 'interview']),
      app('j-plain', ['new', 'screening']),
      app('j-in', ['new'], '2025-01-01T00:00:00Z'),
    ];
    const one = passRateReport(apps, jobs, 'j-in', Date.parse('2026-11-01'), Infinity);
    expect(one.map((r) => r.stage)).toEqual(['new', 'screening', 'assessment', 'interview', 'final_interview', 'offer', 'hired']);
    expect(one[0].reached).toBe(1);
    const all = passRateReport(apps, jobs, undefined);
    expect(all.map((r) => r.stage)).toEqual(['new', 'screening', 'assessment', 'interview', 'final_interview', 'offer', 'hired']);
    expect(all[0]).toMatchObject({ reached: 3, next: 2, rate: 67 });
  });
});
