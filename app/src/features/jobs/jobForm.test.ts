import { describe, expect, it } from 'vitest';
import { buildSeed } from '../../data/seed';
import { normalizeRole } from '../../domain/permissions';
import type { Jd } from '../../domain/types';
import { daysOpen, firstErrorStep, isRecruiterRole, jobFieldsFromJd, recruiterOptions, validateJobForm } from './jobForm';

const valid = { jd: 'jd-1', title: 'Dev', recruiters: ['u-1'] };

describe('jobFieldsFromJd', () => {
  const jd = { id: 'jd-x', title: 'Senior Growth Marketer', domains: ['E-commerce'], seniority: 'Senior', location: 'Da Nang', workingModel: 'Hybrid', education: 'bachelor' } as Jd;

  it('maps location, workplace, level and education; department follows an earlier job on the same JD', () => {
    expect(jobFieldsFromJd(jd, [{ jdId: 'jd-x', department: 'Growth' }])).toEqual({
      department: 'Growth', location: 'Da Nang', workplace: 'hybrid', level: 'Senior', education: 'bachelor',
    });
  });

  it('guesses the department from the title when no job uses the JD yet', () => {
    expect(jobFieldsFromJd(jd, []).department).toBe('Marketing');
    expect(jobFieldsFromJd({ ...jd, title: 'Java Developer', seniority: undefined }, []).department).toBe('Engineering');
    expect(jobFieldsFromJd({ ...jd, title: 'Office Assistant', domains: [] }, []).department).toBe('');
  });

  it("prefers the JD's own department over earlier jobs and the guess", () => {
    expect(jobFieldsFromJd({ ...jd, department: 'Growth Team' }, [{ jdId: 'jd-x', department: 'Growth' }]).department).toBe('Growth Team');
  });

  it('never carries pay', () => {
    expect(Object.keys(jobFieldsFromJd(jd, []))).not.toContain('salaryMin');
  });
});

describe('daysOpen', () => {
  it('is 0 for a job with no open date yet', () => {
    expect(daysOpen({ openedAt: undefined } as never)).toBe(0);
  });
});

describe('validateJobForm', () => {
  it('requires a JD and a non-blank title', () => {
    expect(validateJobForm({ jd: '', title: '  ', recruiters: [] }, false)).toEqual({ jd: 'jobs.drawer.err.jd', title: 'jobs.drawer.err.title' });
  });

  it('requires a recruiter only when asked to', () => {
    expect(validateJobForm({ ...valid, recruiters: [] }, true)).toEqual({ recruiters: 'jobs.drawer.err.recruiters' });
    expect(validateJobForm({ ...valid, recruiters: [] }, false)).toEqual({});
  });

  it('rejects a salary range whose From is above To', () => {
    expect(validateJobForm({ ...valid, salaryMin: 50, salaryMax: 40 }, true)).toEqual({ salary: 'jobs.drawer.err.salary' });
    expect(validateJobForm({ ...valid, salaryMin: 50 }, true)).toEqual({});
  });

  it('passes a complete form', () => {
    expect(validateJobForm(valid, true)).toEqual({});
  });
});

describe('firstErrorStep', () => {
  it('picks the earliest step with an error', () => {
    expect(firstErrorStep({ salary: 'x', title: 'y' })).toBe(0);
    expect(firstErrorStep({ recruiters: 'x' })).toBe(2);
    expect(firstErrorStep({})).toBeUndefined();
  });
});

describe('recruiter options', () => {
  const { users } = buildSeed();

  it('treats Super Admin, Recruitment Lead and Recruiter as recruiters', () => {
    expect(['Super Admin', 'Recruitment Lead', 'Recruiter'].every(isRecruiterRole)).toBe(true);
    expect(['Hiring Manager', 'Interviewer', 'Candidate'].some(isRecruiterRole)).toBe(false);
  });

  it('lists only recruiter roles, plus anyone already selected', () => {
    const plain = recruiterOptions(users, []);
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.every((u) => ['Super Admin', 'Recruitment Lead', 'Recruiter'].includes(normalizeRole(u.role)))).toBe(true);
    const hm = users.find((u) => u.status === 'Active' && normalizeRole(u.role) === 'Hiring Manager')!;
    expect(recruiterOptions(users, [hm.id]).map((u) => u.id)).toContain(hm.id);
  });

  it('keeps an inactive recruiter who is already on the job visible, so it can be unticked', () => {
    const gone = { ...users.find((u) => u.id === 'u-huy')!, status: 'Inactive' };
    const others = users.filter((u) => u.id !== 'u-huy');
    expect(recruiterOptions([...others, gone], ['u-huy']).map((u) => u.id)).toContain('u-huy');
    expect(recruiterOptions([...others, gone], []).map((u) => u.id)).not.toContain('u-huy');
  });
});
