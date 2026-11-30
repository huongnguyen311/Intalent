import { describe, expect, it } from 'vitest';
import { addCriterion, averageOf, criteriaOf, lockedKeys, removeCriterion, roleFamily, roundFocus, scorecardTemplate, validScores, withLocked } from './scorecard';
import type { Job } from './types';

const job = (p: Partial<Job>) => ({ id: 'j', jdId: 'jd', title: 'Senior Frontend Developer', department: 'Engineering', level: 'Senior', ...p }) as Job;
const keys = (j: Job, round: string, skills = ['React', 'TypeScript', 'Vue']) => scorecardTemplate(j, { skills }, round).criteria.map((c) => c.key);

describe('scorecard template', () => {
  it('reads the job family and the round focus', () => {
    expect(roleFamily(job({}))).toBe('engineering');
    expect(roleFamily(job({ department: 'Marketing', title: 'Growth Marketing Manager' }))).toBe('marketing');
    expect(roleFamily(job({ department: 'Finance', title: 'Accountant' }))).toBe('general');
    expect(roundFocus('Technical interview')).toBe('technical');
    expect(roundFocus('Final interview')).toBe('final');
    expect(roundFocus('Phỏng vấn vòng cuối')).toBe('final');
    expect(roundFocus('Intro call')).toBe('general');
  });

  it('a technical round of an engineering job leads with the JD skills, then engineering competencies', () => {
    expect(keys(job({}), 'Technical interview')).toEqual(['skill:React', 'skill:TypeScript', 'skill:Vue', 'problem', 'design', 'communication', 'culture']);
  });

  it('a final round leads with competencies and adds motivation; lead roles add leadership', () => {
    expect(keys(job({ level: 'Lead', title: 'Tech Lead' }), 'Final interview', ['Node.js'])).toEqual(
      ['problem', 'design', 'communication', 'leadership', 'culture', 'motivation', 'skill:Node.js'],
    );
  });

  it('a marketing job is scored on marketing competencies and caps the JD skills at five', () => {
    const k = keys(job({ department: 'Marketing', title: 'Growth Marketing Manager', level: 'Middle' }), 'Case study', ['A', 'B', 'C', 'D', 'E', 'F']);
    expect(k.filter((x) => x.startsWith('skill:'))).toHaveLength(5);
    expect(k).toEqual(expect.arrayContaining(['strategy', 'analytics', 'execution', 'communication', 'culture', 'leadership']));
  });

  it('requires every competency but lets skills go unscored; averages only what was scored', () => {
    const c = scorecardTemplate(job({}), { skills: ['React'] }, 'Technical interview').criteria;
    const core = { problem: 4, design: 3, communication: 5, culture: 4 };
    expect(validScores(core, c)).toBe(true);
    expect(validScores({ ...core, design: 0 }, c)).toBe(false);
    expect(validScores({ ...core, 'skill:React': 6 }, c)).toBe(false);
    // A competency the interviewer could not assess may be marked so; at least one must still be scored.
    expect(validScores({ ...core, design: 0 }, c, ['design'])).toBe(true);
    expect(validScores({ problem: 0, design: 0, communication: 0, culture: 0 }, c, ['problem', 'design', 'communication', 'culture'])).toBe(false);
    expect(averageOf({ ...core, 'skill:React': 0 })).toBe(4);
  });

  it('the interviewer adds criteria at the end of their group, never twice', () => {
    const c = scorecardTemplate(job({}), { skills: ['React'] }, 'Technical interview').criteria;
    const a = addCriterion(c, 'skill', 'GraphQL');
    expect(a.map((x) => x.key)).toEqual(['skill:React', 'skill:GraphQL', 'problem', 'design', 'communication', 'culture']);
    expect(addCriterion(a, 'skill', ' graphql ')).toBe(a);
    const b = addCriterion(a, 'core', 'Leadership & mentoring', 'leadership');
    expect(b[b.length - 1]).toEqual({ key: 'leadership', group: 'core' });
    expect(addCriterion(b, 'core', 'Teamwork').slice(-1)[0]).toEqual({ key: 'core:Teamwork', group: 'core', label: 'Teamwork' });
    expect(addCriterion(b, 'core', '   ')).toBe(b);
    expect(addCriterion(b, 'core', 'Problem solving', 'problem')).toBe(b);
  });

  it('removes a criterion but keeps at least one core competency', () => {
    const c = scorecardTemplate(job({}), { skills: ['React'] }, 'Technical interview').criteria;
    expect(removeCriterion(c, 'skill:React').map((x) => x.key)).toEqual(['problem', 'design', 'communication', 'culture']);
    const one = [{ key: 'skill:React', group: 'skill' as const }, { key: 'problem', group: 'core' as const }];
    expect(removeCriterion(one, 'problem')).toBe(one);
    expect(validScores({ 'skill:React': 4 }, [one[0]])).toBe(false);
  });

  it('locks the suggested core competencies; JD skills and added criteria stay removable', () => {
    const t = scorecardTemplate(job({}), { skills: ['React'] }, 'Technical interview');
    const locked = lockedKeys(t);
    expect([...locked]).toEqual(['problem', 'design', 'communication', 'culture']);
    const added = addCriterion(t.criteria, 'core', 'Teamwork');
    expect(removeCriterion(added, 'problem', locked)).toBe(added);
    expect(removeCriterion(added, 'core:Teamwork', locked).map((x) => x.key)).not.toContain('core:Teamwork');
    expect(removeCriterion(added, 'skill:React', locked).map((x) => x.key)).not.toContain('skill:React');
  });

  it('puts back locked competencies a saved card is missing', () => {
    const t = scorecardTemplate(job({}), { skills: [] }, 'Technical interview');
    const saved = t.criteria.filter((c) => c.key !== 'design');
    expect(withLocked(saved, t).map((c) => c.key)).toEqual(['problem', 'communication', 'culture', 'design']);
    expect(withLocked(t.criteria, t)).toBe(t.criteria);
  });

  it('cards saved before templates keep the four fixed criteria', () => {
    expect(criteriaOf({}).map((c) => c.key)).toEqual(['technical', 'communication', 'problem', 'culture']);
  });
});
