import { canEdit, effectiveStatus, launchStatus, nextCampaignCode } from '../../domain/campaigns';
import type { Campaign, CampaignStatus } from '../../domain/types';
import type { DemoActions, Env, Get, Set } from './types';
import { logAudit } from './audit';

/** The only status moves the detail page offers; Launch (draft -> scheduled/active) has its own action. */
const MOVES: Partial<Record<CampaignStatus, CampaignStatus[]>> = {
  active: ['paused', 'completed', 'cancelled'],
  paused: ['active', 'completed', 'cancelled'],
  draft: ['cancelled'],
  scheduled: ['cancelled'],
};

export function campaignActions(
  set: Set,
  get: Get,
  env: Env,
): Pick<DemoActions, 'createCampaign' | 'updateCampaign' | 'launchCampaign' | 'setCampaignStatus'> {
  const today = () => env.now().slice(0, 10);
  const touch = (id: string, change: (c: Campaign) => Campaign | null): boolean => {
    const current = get().campaigns.find((c) => c.id === id);
    const next = current && change(current);
    if (!next) return false;
    set((s) => ({ campaigns: s.campaigns.map((c) => (c.id === id ? next : c)) }));
    return true;
  };

  return {
    createCampaign(input, { launch, id }) {
      const createdAt = env.now();
      const campaign: Campaign = {
        ...input,
        id: id ?? env.id('camp'),
        code: nextCampaignCode(get().campaigns, createdAt),
        name: input.name.trim(),
        status: launch ? launchStatus(input.start, today()) : 'draft',
        stats: { views: 0 },
        createdAt,
      };
      set((s) => ({ campaigns: [campaign, ...s.campaigns] }));
      logAudit(set, get, createdAt, { type: 'campaign_created', campaignId: campaign.id, detail: `Campaign created: ${campaign.code} ${campaign.name} (${campaign.status})` });
      return campaign;
    },

    updateCampaign(id, patch) {
      const ok = touch(id, (c) => (canEdit(c) ? { ...c, ...patch, ...(patch.name !== undefined ? { name: patch.name.trim() } : {}) } : null));
      const c = get().campaigns.find((x) => x.id === id);
      if (ok && c) logAudit(set, get, env.now(), { type: 'campaign_updated', campaignId: id, detail: `Campaign edited: ${c.code} (${Object.keys(patch).join(', ')})` });
      return ok;
    },

    launchCampaign(id) {
      const ok = touch(id, (c) => (c.status === 'draft' && c.end.slice(0, 10) >= today() ? { ...c, status: launchStatus(c.start, today()) } : null));
      const c = get().campaigns.find((x) => x.id === id);
      if (ok && c) logAudit(set, get, env.now(), { type: 'campaign_status_changed', campaignId: id, detail: `${c.code}: draft → ${c.status}` });
      return ok;
    },

    // A scheduled campaign past its start is running, so it moves like an active one.
    setCampaignStatus(id, status) {
      const before = get().campaigns.find((x) => x.id === id);
      const from = before ? effectiveStatus(before, today()) : undefined;
      const ok = touch(id, (c) => (MOVES[effectiveStatus(c, today())]?.includes(status) ? { ...c, status } : null));
      if (ok && before) logAudit(set, get, env.now(), { type: 'campaign_status_changed', campaignId: id, detail: `${before.code}: ${from} → ${status}` });
      return ok;
    },
  };
}
