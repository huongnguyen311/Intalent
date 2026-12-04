import { findDuplicate } from '../../domain/dedupe';
import { normalizeEmail } from '../../domain/normalize';
import type { Activity, Candidate } from '../../domain/types';
import type { DemoActions, Env, Get, Set } from './types';

function union(a: string[], b: string[] = []): string[] {
  return [...new Set([...a, ...b])];
}

export function candidateActions(set: Set, get: Get, env: Env): Pick<DemoActions, 'upsertCandidate' | 'updateCandidate' | 'anonymizeCandidate' | 'revealContact' | 'logContactExport' | 'logParseFailure' | 'logMatchingExport' | 'tagUploadBatch'> {
  return {
    tagUploadBatch(batch, candidateId) {
      const c = get().candidates.find((x) => x.id === candidateId);
      if (!c) return false;
      set((s) => ({
        uploadBatches: (s.uploadBatches ?? []).some((b) => b.id === batch.id) ? s.uploadBatches : [...(s.uploadBatches ?? []), batch],
        candidates: s.candidates.map((x) =>
          x.id === candidateId && !(x.uploadBatches ?? []).includes(batch.id) ? { ...x, uploadBatches: [...(x.uploadBatches ?? []), batch.id] } : x),
      }));
      return true;
    },

    updateCandidate(id, patch, by, opts) {
      const existing = get().candidates.find((c) => c.id === id);
      if (!existing) return { ok: false, reason: 'not_found' };
      const updated: Candidate = {
        ...existing,
        ...patch,
        ...(patch.email !== undefined ? { email: normalizeEmail(patch.email) } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone.trim() } : {}),
        ...(by ? { updatedBy: by, updatedAt: env.now() } : {}),
      };
      // One Candidate per real person: an edit may not make this profile collide with another one.
      const conflict = findDuplicate(get().candidates.filter((c) => c.id !== id), updated);
      if (conflict) return { ok: false, reason: 'duplicate', conflictId: conflict.id };
      // Audit user edits (not system bookkeeping): which fields changed, and the "do not hire" flag on its own.
      const events: Activity[] = [];
      if (by && opts?.audit !== false) {
        const at = env.now();
        const changed = (Object.keys(patch) as Array<keyof Candidate>)
          .filter((k) => k !== 'updatedBy' && k !== 'updatedAt' && JSON.stringify(existing[k]) !== JSON.stringify(updated[k]));
        if (changed.includes('doNotHire')) {
          events.push({
            type: 'candidate_dnh_changed', candidateId: id, by, at,
            detail: updated.doNotHire ? `Marked "do not hire": ${updated.doNotHire.reason}` : '"Do not hire" flag cleared',
          });
        }
        const fields = changed.filter((k) => k !== 'doNotHire');
        if (fields.length) events.push({ type: 'candidate_updated', candidateId: id, by, at, detail: `Profile edited: ${fields.join(', ')}` });
      }
      set((s) => ({
        candidates: s.candidates.map((c) => (c.id === id ? updated : c)),
        ...(events.length ? { activities: [...s.activities, ...events] } : {}),
      }));
      return { ok: true, candidate: updated };
    },

    revealContact(id, by) {
      const c = get().candidates.find((x) => x.id === id);
      if (!c) return false;
      // The audit entry is also what keeps the contact visible for this user afterwards (see contactAccess).
      const activity: Activity = { type: 'pii_revealed', candidateId: id, by, at: env.now(), detail: 'Viewed email and phone' };
      set((s) => ({ activities: [...s.activities, activity] }));
      return true;
    },

    logParseFailure(fileName, by) {
      set((s) => ({ activities: [...s.activities, { type: 'cv_parse_failed', by, at: env.now(), detail: `Could not read CV: ${fileName}` }] }));
    },

    logContactExport(count, by) {
      const activity: Activity = { type: 'pii_exported', by, at: env.now(), detail: `Exported ${count} candidates with email and phone (CSV)` };
      set((s) => ({ activities: [...s.activities, activity] }));
    },

    logMatchingExport(jdId, count, by) {
      const jd = jdId ? get().jds.find((j) => j.id === jdId) : undefined;
      const activity: Activity = {
        type: 'matching_exported', ...(jdId ? { jdId } : {}), by, at: env.now(),
        detail: `Exported ${count} JD Matching results${jd ? ` for ${jd.code}` : ''} (CSV)`,
      };
      set((s) => ({ activities: [...s.activities, activity] }));
    },

    anonymizeCandidate(id, by) {
      const c = get().candidates.find((x) => x.id === id);
      if (!c || c.anonymizedAt) return false;
      const at = env.now();
      // Keep only what reporting needs (skills, seniority, source, dates); everything that identifies the person goes.
      const anon: Candidate = {
        id: c.id, name: `Anonymized #${c.id.slice(-4)}`, title: '', email: '', phone: '',
        seniority: c.seniority, english: c.english, skills: c.skills, domains: c.domains, tags: [], groups: [],
        cvOwner: c.cvOwner, source: c.source, inTalentPool: true, createdAt: c.createdAt, cv: '',
        consents: (c.consents ?? []).map((x) => (x.withdrawnAt ? x : { ...x, withdrawnAt: at })),
        anonymizedAt: at,
      };
      const activity: Activity = { type: 'candidate_anonymized', candidateId: id, by, at, detail: 'Personal data erased on request' };
      set((s) => ({
        candidates: s.candidates.map((x) => (x.id === id ? anon : x)),
        emails: s.emails.filter((e) => e.candidateId !== id),
        applications: s.applications.map((a) => (a.candidateId === id ? { ...a, answers: undefined, comments: [] } : a)),
        // A candidate login for this profile can no longer sign in.
        users: s.users.map((u) => (u.candidateId === id ? { ...u, status: 'Inactive', email: '' } : u)),
        activities: [...s.activities, activity],
      }));
      return true;
    },

    upsertCandidate(input, ctx) {
      const at = env.now();
      const existing = findDuplicate(get().candidates, input);
      if (existing) {
        // Merge: fill blanks, union list fields; first-touch source and identity are kept.
        const merged: Candidate = {
          ...existing,
          title: existing.title || input.title || '',
          phone: existing.phone || input.phone || '',
          seniority: existing.seniority || input.seniority || '',
          english: existing.english || input.english || '',
          cvOwner: existing.cvOwner || input.cvOwner || '',
          cv: existing.cv || input.cv || '',
          ...((existing.linkedin || input.linkedin) ? { linkedin: existing.linkedin || input.linkedin } : {}),
          skills: union(existing.skills, input.skills),
          domains: union(existing.domains, input.domains),
          tags: union(existing.tags, input.tags),
          groups: union(existing.groups, input.groups),
          ...(input.parse ? { parse: input.parse } : {}),
          // A merged CV file is a new CV version: "CV updated" (lastCvAt) moves, the pool join date (createdAt) does not.
          ...(input.cv?.trim()
            ? { cvVersions: [...(existing.cvVersions ?? []), { id: env.id('cv'), fileName: input.cv.trim(), at, by: ctx.by }] }
            : {}),
        };
        const activity: Activity = {
          type: 'candidate_merged',
          candidateId: existing.id,
          by: ctx.by,
          at,
          detail: `Existing profile updated via ${ctx.source}`,
        };
        set((s) => ({
          candidates: s.candidates.map((c) => (c.id === existing.id ? merged : c)),
          activities: [...s.activities, activity],
        }));
        return { candidate: merged, created: false };
      }
      const candidate: Candidate = {
        id: env.id('cand'),
        name: input.name,
        title: input.title ?? '',
        email: input.email ? normalizeEmail(input.email) : '',
        phone: input.phone ?? '',
        seniority: input.seniority ?? '',
        english: input.english ?? '',
        skills: input.skills ?? [],
        domains: input.domains ?? [],
        tags: input.tags ?? [],
        groups: input.groups ?? [],
        cvOwner: input.cvOwner ?? ctx.by,
        source: ctx.source,
        inTalentPool: true,
        createdAt: at,
        cv: input.cv ?? '',
        ...(input.linkedin ? { linkedin: input.linkedin } : {}),
        ...(input.parse ? { parse: input.parse } : {}),
      };
      const activity: Activity = {
        type: 'candidate_created',
        candidateId: candidate.id,
        by: ctx.by,
        at,
        detail: `Added to Talent Pool via ${ctx.source}`,
      };
      set((s) => ({ candidates: [...s.candidates, candidate], activities: [...s.activities, activity] }));
      return { candidate, created: true };
    },
  };
}
