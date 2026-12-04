import { createJSONStorage, type PersistOptions } from 'zustand/middleware';
import { buildSeed } from '../data/seed';
import type { DemoState, Prompt } from '../domain/types';
import { applyBackfills } from './backfills';
import { removeAiScreening } from './removeAiScreening';
import { initialDefaultPipeline } from '../domain/defaultPipeline';

export const PERSIST_KEY = 'intalent-demo';
export const PERSIST_VERSION = 26;

/** Only data is persisted; actions are re-attached by the store. */
export function pickData(s: DemoState): DemoState {
  return {
    candidates: s.candidates,
    applications: s.applications,
    jobs: s.jobs,
    campaigns: s.campaigns,
    notes: s.notes,
    activities: s.activities,
    users: s.users,
    jds: s.jds,
    taxonomy: s.taxonomy,
    prompts: s.prompts,
    chats: s.chats,
    emails: s.emails,
    ui: s.ui,
    ...(s.company ? { company: s.company } : {}),
    ...(s.backfills ? { backfills: s.backfills } : {}),
    ...(s.defaultPipeline ? { defaultPipeline: s.defaultPipeline } : {}),
    ...(s.uploadBatches ? { uploadBatches: s.uploadBatches } : {}),
  };
}

const COLLECTIONS = [
  'candidates', 'applications', 'jobs', 'campaigns', 'notes',
  'activities', 'users', 'jds', 'taxonomy', 'prompts', 'chats',
] as const;

const isLang = (v: unknown) => v === 'en' || v === 'vi';

/** True when every collection is an array and ui is an object with the expected fields. */
export function isValidState(s: unknown): s is DemoState {
  if (typeof s !== 'object' || s === null) return false;
  const o = s as Record<string, unknown>;
  if (!COLLECTIONS.every((k) => Array.isArray(o[k]))) return false;
  // `emails` arrived later: older saves lack it (filled on merge) but it must be a list when present.
  if (o.emails !== undefined && !Array.isArray(o.emails)) return false;
  const ui = o.ui as Record<string, unknown> | null | undefined;
  return (
    typeof ui === 'object' && ui !== null &&
    isLang(ui.lang) && typeof ui.piiUnlocked === 'boolean' &&
    // careersLang is absent in older saves (filled from seed on merge) but must be valid when present.
    (ui.careersLang === undefined || isLang(ui.careersLang))
  );
}

/**
 * Built-in email templates saved before subjects carried {{job}} (the job used to be appended on send): they get the
 * seed's English subject, and a Vietnamese subject still at its old default gets the new one; edited subjects stay.
 */
function withSubject(p: Prompt, seed: Prompt | undefined): Prompt {
  if (!p.id.startsWith('email-') || !seed || p.subject !== undefined) return p;
  const oldVi = seed.subjectVi?.replace(/ – \{\{job\}\}$/, '');
  return { ...p, subject: seed.subject, ...(p.subjectVi === oldVi ? { subjectVi: seed.subjectVi } : {}) };
}

/**
 * `name` is the active workspace's storage key; `fallback` builds its starting data when nothing valid is saved
 * (the demo seed for the original workspace, an empty workspace otherwise).
 */
export function persistOptions<T extends DemoState>(
  storage: Storage,
  name: string = PERSIST_KEY,
  fallback: () => DemoState = () => buildSeed(undefined, Date.now()),
): PersistOptions<T, DemoState> {
  return {
    // Same-version payloads skip migrate, so shape-validate here; invalid -> seed.
    merge: (persisted, current) => {
      if (!isValidState(persisted)) return { ...current, ...fallback() };
      const seed = buildSeed(undefined, Date.now());
      // Saves from before the hiring features get the email log and the new email templates added, keeping everything else.
      const missingTemplates = seed.prompts.filter((p) => /^(email|content)-/.test(p.id) && !persisted.prompts.some((x) => x.id === p.id));
      // Email templates saved before the Vietnamese versions existed get the seed's Vietnamese subject/body; edits stay.
      const prompts = persisted.prompts.map((p) => {
        const vi = p.id.startsWith('email-') && p.textVi === undefined ? seed.prompts.find((x) => x.id === p.id) : undefined;
        const withVi = vi ? { ...p, subjectVi: vi.subjectVi, textVi: vi.textVi } : p;
        return withSubject(withVi, seed.prompts.find((x) => x.id === p.id));
      });
      // AI Screening is no longer a stage: older saves get it folded into Screening (every workspace, every load).
      const merged: DemoState = removeAiScreening({
        ...persisted,
        emails: persisted.emails ?? [],
        prompts: [...prompts, ...missingTemplates],
        ui: { ...seed.ui, ...persisted.ui },
        // Saves from before the workspace default pipeline get the initial one (the InApps process).
        defaultPipeline: persisted.defaultPipeline ?? initialDefaultPipeline(),
      });
      // New demo data (e.g. the InApps rounds on job-8/9) reaches saves made before it, once, in the demo workspace only.
      return { ...current, ...(name === PERSIST_KEY ? applyBackfills(merged, Date.now(), seed) : merged) };
    },
    name,
    version: PERSIST_VERSION,
    storage: createJSONStorage(() => storage),
    partialize: (s) => pickData(s),
    // Any version mismatch (including a missing/garbled payload) resets to seed.
    migrate: () => fallback(),
  };
}
