import { describe, expect, it } from 'vitest';
import { actionItems } from '../domain/actionItems';
import { scoredOnOldJd } from '../domain/aiEvaluation';
import { showFilledBanner } from '../domain/jobClose';
import { offerExpired } from '../domain/offerExpiry';
import { dueReminders, interviewIcs, scorecardLink } from '../domain/panelMail';
import type { InterviewInput, OfferInput } from '../domain/types';
import { createDemoStore } from './store';

// Flows agreed in the COO flow review (sheet "Review luồng, COO", points 1–14).

const memoryStorage = (): Storage => {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
};

const NOW = '2026-11-16T10:00:00.000Z';
const IV: InterviewInput = { round: 'Technical', at: '2026-11-20T10:00', durationMin: 60, mode: 'online', place: 'https://meet.example.com/x', interviewers: ['u-thu'] };
const OFFER: OfferInput = { salary: 45_000_000, currency: 'VND', startDate: '2026-12-15', contract: 'Full-time', validUntil: '2026-11-25' };

function setup() {
  const store = createDemoStore(memoryStorage(), () => NOW);
  store.setState({ applications: [], activities: [], emails: [] });
  const s = () => store.getState();
  const add = (i = 0, jobId = 'job-1') => {
    const c = s().candidates.filter((x) => x.email)[i];
    const r = s().addToPipeline(c.id, jobId, { via: 'manual', source: 'Manual', by: 'u-admin' });
    if (!r.ok) throw new Error('not added');
    return r.application.id;
  };
  const find = (id: string) => s().applications.find((a) => a.id === id)!;
  return { store, s, add, find };
}

describe('point 1: panel emails with a calendar file', () => {
  it('records an invite, an update and a cancellation for the panel', () => {
    const { s, add, find } = setup();
    const id = add();
    const iv = s().scheduleInterview(id, IV, 'u-admin')!;
    expect(find(id).interviews![0].panelMail).toEqual([{ kind: 'invite', to: ['u-thu'], at: NOW }]);
    s().rescheduleInterview(id, iv.id, { ...IV, at: '2026-11-21T10:00', interviewers: ['u-thu', 'u-admin'] }, 'u-admin');
    expect(find(id).interviews![0].panelMail!.slice(-1)[0]).toMatchObject({ kind: 'update', to: ['u-thu', 'u-admin'] });
    s().cancelInterview(id, iv.id, 'u-admin');
    expect(find(id).interviews![0].panelMail!.slice(-1)[0]).toMatchObject({ kind: 'cancel' });
  });
  it('builds an .ics whose UID stays and SEQUENCE grows, and a scorecard link to the round', () => {
    const { s, add, find } = setup();
    const id = add();
    const iv = s().scheduleInterview(id, IV, 'u-admin')!;
    s().rescheduleInterview(id, iv.id, { ...IV, at: '2026-11-21T14:30' }, 'u-admin');
    const ics = interviewIcs(find(id).interviews![0], { title: 'Interview', description: 'x' });
    expect(ics).toContain(`UID:${iv.id}@intalent`);
    expect(ics).toContain('SEQUENCE:1');
    expect(ics).toContain('20261121T143000');
    expect(scorecardLink('https://app', id, iv.id)).toBe(`https://app/my-interviews?app=${id}&round=${iv.id}`);
  });
});

describe('point 2: a declined offer', () => {
  it('moves the card to Rejected as "candidate declined the offer" without any email', () => {
    const { s, add, find } = setup();
    const id = add();
    s().saveOffer(id, OFFER, 'u-admin');
    s().markOfferSent(id, 'u-admin');
    expect(s().respondOffer(id, false, 'u-admin', 'Took another offer')).toBe(true);
    expect(find(id)).toMatchObject({ stage: 'rejected', rejectedCode: 'offer_declined' });
    expect(s().emails).toHaveLength(0);
  });
});

describe('point 3: closing a job', () => {
  it('rejects everyone in process with one reason, cancels their rounds, keeps sent offers', () => {
    const { s, add, find } = setup();
    const a = add(0);
    const b = add(1);
    const c = add(2);
    s().scheduleInterview(a, IV, 'u-admin');
    s().saveOffer(c, OFFER, 'u-admin');
    s().markOfferSent(c, 'u-admin');
    const r = s().closeJob('job-1', 'u-admin', 'job_closed')!;
    expect(r.rejected.sort()).toEqual([a, b].sort());
    expect(r.keptOffers).toEqual([c]);
    expect(find(a)).toMatchObject({ stage: 'rejected', rejectedCode: 'job_closed' });
    expect(find(a).interviews![0].status).toBe('cancelled');
    expect(find(c).stage).toBe('offer');
    expect(s().jobs.find((j) => j.id === 'job-1')!.status).toBe('closed');
    expect(s().emails).toHaveLength(0);
  });
});

describe('point 4: rule rejections', () => {
  const rejectAll = { id: 'r-low', enabled: true, from: 'new' as const, when: 'score_lt' as const, score: 101, to: 'rejected' as const, rejectCode: 'skills' as const };
  it('never email, wait for HR, and can be confirmed or undone', () => {
    const { s, add, find } = setup();
    s().updateJob('job-1', { automations: [rejectAll] });
    const id = add();
    s().runAiEvaluation(id, 'u-admin');
    expect(find(id)).toMatchObject({ stage: 'rejected', rejectedCode: 'skills', autoRejected: { ruleId: 'r-low', from: 'new' } });
    expect(s().emails).toHaveLength(0);
    const rec = s().users.find((u) => u.role === 'Recruiter')!;
    s().updateJob('job-1', { collaborators: [rec.id] });
    expect(actionItems(s().applications, s().jobs, rec, Date.parse(NOW)).map((i) => i.kind)).toContain('auto_reject');
    expect(s().undoAutoReject(id, 'u-admin')).toBe(true);
    expect(find(id).stage).toBe('new');
    expect(find(id).autoRejected).toBeUndefined();
  });
  it('confirming keeps the card in Rejected and clears the mark', () => {
    const { s, add, find } = setup();
    s().updateJob('job-1', { automations: [rejectAll] });
    const id = add();
    s().runAiEvaluation(id, 'u-admin');
    expect(s().confirmAutoReject(id, 'u-admin')).toBe(true);
    expect(find(id).stage).toBe('rejected');
    expect(find(id).autoRejected).toBeUndefined();
  });
});

describe('point 7: a Hiring Manager rejects', () => {
  it('leaves the rejection email to the recruiter', () => {
    const { s, add, find } = setup();
    const hm = s().users.find((u) => u.role === 'Hiring Manager')!;
    const id = add();
    s().moveStage(id, 'rejected', hm.id, undefined, undefined, { code: 'skills' });
    expect(find(id).rejectEmailDue).toMatchObject({ by: hm.id });
    expect(s().dismissRejectEmail(id, 'u-admin')).toBe(true);
    expect(find(id).rejectEmailDue).toBeUndefined();
  });
});

describe('point 8: re-opening a rejected candidate', () => {
  it('needs a reason and keeps the old rejection in the stage history', () => {
    const { s, add, find } = setup();
    const id = add();
    s().moveStage(id, 'rejected', 'u-admin', undefined, undefined, { code: 'salary' });
    expect(s().moveStage(id, 'screening', 'u-admin')).toBe(false);
    expect(s().moveStage(id, 'screening', 'u-admin', undefined, 'Budget raised')).toBe(true);
    expect(find(id).history.map((h) => h.stage)).toEqual(['new', 'rejected', 'screening']);
  });

  it('is never rejected again by an AI-score rule', () => {
    const { s, add, find } = setup();
    s().updateJob('job-1', { automations: [{ id: 'r-low', enabled: true, from: 'new', when: 'score_lt', score: 101, to: 'rejected', rejectCode: 'skills' }] });
    const id = add();
    s().runAiEvaluation(id, 'u-admin');
    expect(find(id).stage).toBe('rejected');
    expect(s().moveStage(id, 'new', 'u-admin', undefined, 'Re-check the CV')).toBe(true);
    s().runAiEvaluation(id, 'u-admin');
    expect(find(id).stage).toBe('new');
  });
});

describe('point 9: upload runs', () => {
  it('tags created and merged profiles with the run', () => {
    const { s } = setup();
    const c = s().candidates[0];
    const batch = { id: 'ub-1', by: 'u-admin', at: NOW, files: 3 };
    expect(s().tagUploadBatch(batch, c.id)).toBe(true);
    s().tagUploadBatch(batch, c.id);
    expect(s().candidates[0].uploadBatches).toEqual(['ub-1']);
    expect(s().uploadBatches).toEqual([batch]);
  });
});

describe('point 10: JD edits and re-scoring', () => {
  it('marks scores made before a criteria change, and re-scoring never runs the rules', () => {
    const { store, s, add, find } = setup();
    const job = s().jobs.find((j) => j.id === 'job-1')!;
    const id = add();
    s().runAiEvaluation(id, 'u-admin');
    const jd = s().jds.find((j) => j.id === job.jdId)!;
    const jdNow = () => s().jds.find((j) => j.id === jd.id);
    // A change that does not touch the criteria keeps the score current.
    s().updateJd(jd.id, { summary: 'New pitch' });
    expect(jdNow()?.criteriaChangedAt).toBeUndefined();
    // Score made yesterday, criteria changed today.
    store.setState((st) => ({
      applications: st.applications.map((a) => (a.id === id ? { ...a, aiEvaluations: a.aiEvaluations!.map((e) => ({ ...e, at: '2026-11-15T10:00:00.000Z' })) } : a)),
    }));
    s().updateJd(jd.id, { skills: [...jd.skills, 'Kubernetes'] });
    expect(scoredOnOldJd(find(id), jdNow())).toBe(true);
    // Ended applications are never re-scored, so they never carry the label either.
    expect(scoredOnOldJd({ ...find(id), stage: 'rejected' }, jdNow())).toBe(false);
    expect(scoredOnOldJd({ ...find(id), stage: 'hired' }, jdNow())).toBe(false);
    // A rule that would reject everyone does not fire on a re-score.
    s().updateJob('job-1', { automations: [{ id: 'r', enabled: true, from: 'new', when: 'score_lt', score: 101, to: 'rejected', rejectCode: 'skills' }] });
    expect(s().rescoreJd(jd.id, 'u-admin')).toBeGreaterThan(0);
    expect(find(id).stage).toBe('new');
    expect(scoredOnOldJd(find(id), jdNow())).toBe(false);
  });
});

describe('point 11: offers past their answer date', () => {
  it('reads as expired once validUntil has passed, and shows up in the to-do list', () => {
    expect(offerExpired({ status: 'sent', validUntil: '2026-11-15' }, Date.parse(NOW))).toBe(true);
    expect(offerExpired({ status: 'sent', validUntil: '2026-11-16' }, Date.parse(NOW))).toBe(false);
    expect(offerExpired({ status: 'draft', validUntil: '2026-11-01' }, Date.parse(NOW))).toBe(false);
  });
});

describe('point 12: "do not hire" candidates', () => {
  it('are never moved on by a rule', () => {
    const { s, add, find } = setup();
    const c = s().candidates.filter((x) => x.email)[0];
    s().updateCandidate(c.id, { doNotHire: { reason: 'No-show', by: 'u-admin', at: NOW } });
    s().updateJob('job-1', { automations: [{ id: 'r', enabled: true, from: 'new', when: 'on_enter', to: 'screening' }] });
    const id = add(0);
    expect(find(id).stage).toBe('new');
  });
});

describe('point 13: headcount reached', () => {
  it('shows the banner until HR chooses Later for this hired count', () => {
    expect(showFilledBanner({ status: 'open', headcount: 2 }, 2)).toBe(true);
    expect(showFilledBanner({ status: 'open', headcount: 2, filledBannerDismissedAt: 2 }, 2)).toBe(false);
    expect(showFilledBanner({ status: 'open', headcount: 2, filledBannerDismissedAt: 2 }, 3)).toBe(true);
    expect(showFilledBanner({ status: 'open', headcount: 2 }, 1)).toBe(false);
    expect(showFilledBanner({ status: 'closed', headcount: 2 }, 2)).toBe(false);
  });
});

describe('point 1: reminders to the panel', () => {
  const iv = (over: object) => ({
    id: 'iv', round: 'R', at: '2026-11-20T10:00', durationMin: 60, mode: 'online' as const, place: '', interviewers: ['a', 'b'],
    status: 'scheduled' as const, scorecards: [], createdBy: 'x', panelMail: [{ kind: 'invite' as const, to: ['a', 'b'], at: '2026-11-10T09:00:00.000Z' }], ...over,
  });
  const at = (s: string) => Date.parse(s);
  it('reminds the panel once, 24 hours before', () => {
    expect(dueReminders({ interviews: [iv({})] }, at('2026-11-19T09:00'))).toEqual([]);
    const due = dueReminders({ interviews: [iv({})] }, at('2026-11-19T11:00'));
    expect(due).toEqual([{ interviewId: 'iv', mail: { kind: 'reminder', to: ['a', 'b'], at: new Date(at('2026-11-19T10:00')).toISOString() } }]);
    expect(dueReminders({ interviews: [iv({ panelMail: [iv({}).panelMail[0], due[0].mail] })] }, at('2026-11-19T12:00'))).toEqual([]);
  });
  it('skips the reminder for a round booked less than 24 hours ahead', () => {
    expect(dueReminders({ interviews: [iv({ panelMail: [{ kind: 'invite', to: ['a'], at: new Date(at('2026-11-19T20:00')).toISOString() }] })] }, at('2026-11-19T21:00'))).toEqual([]);
  });
  it('reminds only those without a scorecard, once, 24 hours after the start', () => {
    const done = iv({ status: 'done', scorecards: [{ by: 'a' }] });
    expect(dueReminders({ interviews: [done] }, at('2026-11-21T09:00'))).toEqual([]);
    const due = dueReminders({ interviews: [done] }, at('2026-11-21T11:00'));
    expect(due.map((d) => d.mail)).toEqual([{ kind: 'scorecard', to: ['b'], at: new Date(at('2026-11-21T10:00')).toISOString() }]);
  });
  it('the store records due reminders once', () => {
    const { s, add, find } = setup();
    const id = add();
    s().scheduleInterview(id, IV, 'u-admin');
    expect(s().sendDueReminders('2026-11-19T12:00:00')).toBe(1);
    expect(s().sendDueReminders('2026-11-19T13:00:00')).toBe(0);
    expect(find(id).interviews![0].panelMail!.map((m) => m.kind)).toEqual(['invite', 'reminder']);
    expect(s().sendDueReminders('2026-11-21T12:00:00')).toBe(1);
    expect(find(id).interviews![0].panelMail!.slice(-1)[0]).toMatchObject({ kind: 'scorecard', to: ['u-thu'] });
  });
});
