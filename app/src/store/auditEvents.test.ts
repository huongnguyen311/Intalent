import { describe, expect, it } from 'vitest';
import { campaignJobRows, campaignStats, effectiveStatus } from '../domain/campaigns';
import type { ActivityType } from '../domain/types';
import { createDemoStore } from './store';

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
const NOW = '2026-11-27T10:00:00.000Z';
const store = () => {
  const st = createDemoStore(memoryStorage(), () => NOW);
  st.setState((s) => ({ ui: { ...s.ui, actingAs: 'u-admin' } }));
  return st;
};
/** Events of these types logged after `from` (an index into activities). */
const since = (st: ReturnType<typeof store>, from: number, ...types: ActivityType[]) =>
  st.getState().activities.slice(from).filter((a) => types.includes(a.type));

describe('audit log: write actions', () => {
  it('logs JD create, edit, status change and delete with the JD as target', () => {
    const st = store();
    const n = st.getState().activities.length;
    const jd = st.getState().createJd({ title: 'Audit JD', client: '', domains: [], skills: ['React'], body: 'x' });
    st.getState().updateJd(jd.id, { title: 'Audit JD 2' });
    st.getState().setJdStatus(jd.id, 'Published');
    st.getState().deleteJd(jd.id);
    const ev = since(st, n, 'jd_created', 'jd_updated', 'jd_deleted');
    expect(ev.map((e) => e.type)).toEqual(['jd_created', 'jd_updated', 'jd_updated', 'jd_deleted']);
    expect(ev.every((e) => e.jdId === jd.id && e.by === 'u-admin')).toBe(true);
  });

  it('logs campaign create, edit and status moves; a refused edit logs nothing', () => {
    const st = store();
    const n = st.getState().activities.length;
    const c = st.getState().createCampaign(
      { name: 'Audit push', owner: 'u-admin', start: '2026-11-01', end: '2026-12-31', goals: {} },
      { launch: true },
    );
    st.getState().updateCampaign(c.id, { description: 'More' });
    st.getState().setCampaignStatus(c.id, 'cancelled');
    st.getState().updateCampaign(c.id, { description: 'Refused' });
    const ev = since(st, n, 'campaign_created', 'campaign_updated', 'campaign_status_changed');
    expect(ev.map((e) => e.type)).toEqual(['campaign_created', 'campaign_updated', 'campaign_status_changed']);
    expect(ev[2].detail).toContain('active → cancelled');
    expect(ev.every((e) => e.campaignId === c.id)).toBe(true);
  });

  it('logs taxonomy changes and system config edits', () => {
    const st = store();
    const n = st.getState().activities.length;
    const r = st.getState().addTaxonomy('domain', 'Audit domain');
    if (!r.ok) throw new Error('expected ok');
    st.getState().renameTaxonomy(r.item.id, 'Audit domain 2');
    st.getState().setTaxonomyActive(r.item.id, false);
    st.getState().updatePrompt(st.getState().prompts[0].id, { text: 'New prompt' });
    expect(since(st, n, 'taxonomy_changed')).toHaveLength(3);
    expect(since(st, n, 'config_updated')[0].detail).toContain(st.getState().prompts[0].name);
  });

  it('logs profile field edits and the do-not-hire flag separately; system writes and self-service are not doubled', () => {
    const st = store();
    const c = st.getState().candidates[0];
    const n = st.getState().activities.length;
    st.getState().updateCandidate(c.id, { title: 'Staff Engineer' }, 'u-admin');
    st.getState().updateCandidate(c.id, { doNotHire: { reason: 'No-show', by: 'u-admin', at: NOW } }, 'u-admin');
    st.getState().updateCandidate(c.id, { doNotHire: undefined }, 'u-admin');
    st.getState().updateCandidate(c.id, { cv: 'parsed text' });
    expect(since(st, n, 'candidate_updated').map((e) => e.detail)).toEqual(['Profile edited: title']);
    expect(since(st, n, 'candidate_dnh_changed').map((e) => e.detail)).toEqual(['Marked "do not hire": No-show', '"Do not hire" flag cleared']);

    const m = st.getState().activities.length;
    st.getState().selfUpdate(c.id, { location: 'Hue' }, 'u-cand-1');
    expect(since(st, m, 'candidate_updated', 'candidate_self_update').map((e) => e.type)).toEqual(['candidate_self_update']);
  });

  it('logs a JD Matching CSV export', () => {
    const st = store();
    const jd = st.getState().jds[0];
    st.getState().logMatchingExport(jd.id, 12, 'u-admin');
    const last = st.getState().activities[st.getState().activities.length - 1];
    expect(last).toMatchObject({ type: 'matching_exported', jdId: jd.id, by: 'u-admin' });
    expect(last.detail).toContain(`12 JD Matching results for ${jd.code}`);
  });
});

describe('demo data for campaigns (#13)', () => {
  it('an active campaign has a hire among its credited applicants, so KPIs and the funnel are not all zero', () => {
    const s = store().getState();
    const today = NOW.slice(0, 10);
    const active = s.campaigns.filter((c) => effectiveStatus(c, today) === 'active');
    const hires = active.map((c) => campaignStats(s, c.id).hires);
    expect(Math.max(...hires)).toBeGreaterThan(0);
    expect(active.some((c) => campaignJobRows(s, c).totals.hired > 0)).toBe(true);
  });

  it('demo careers applicants on a job in a running campaign are credited to it', () => {
    const s = store().getState();
    const demo = s.applications.filter((a) => a.id.startsWith('app-demo-') && a.campaignId);
    expect(demo.length).toBeGreaterThan(0);
    for (const a of demo) {
      expect(s.jobs.find((j) => j.id === a.jobId)?.campaignId).toBe(a.campaignId);
      expect(a.via).toBe('campaign');
    }
  });

  it('demo jobs and offers are all in VND', () => {
    const s = store().getState();
    expect(s.jobs.filter((j) => j.currency && j.currency !== 'VND').map((j) => j.id)).toEqual([]);
    expect(s.applications.filter((a) => a.offer && a.offer.currency !== 'VND').map((a) => a.id)).toEqual([]);
  });
});
