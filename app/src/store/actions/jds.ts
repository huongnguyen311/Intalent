import type { Jd } from '../../domain/types';
import { jdRequirements } from '../../domain/jdExtract';
import type { DemoActions, Env, Get, Set } from './types';
import { actorOf, logAudit } from './audit';

/** Next free JD-YYYY-NNN for the year `now` falls in. */
function nextCode(existing: Jd[], now: string): string {
  const year = now.slice(0, 4);
  const used = existing
    .map((j) => /^JD-(\d{4})-(\d+)$/.exec(j.code))
    .filter((m): m is RegExpExecArray => m !== null && m[1] === year)
    .map((m) => Number(m[2]));
  return `JD-${year}-${String(Math.max(0, ...used) + 1).padStart(3, '0')}`;
}

export function jdActions(
  set: Set,
  get: Get,
  env: Env,
): Pick<DemoActions, 'createJd' | 'updateJd' | 'setJdStatus' | 'deleteJd'> {
  const touch = (id: string, change: Partial<Jd>): boolean => {
    if (!get().jds.some((j) => j.id === id)) return false;
    const updatedAt = env.now();
    set((s) => ({ jds: s.jds.map((j) => (j.id === id ? { ...j, ...change, updatedAt } : j)) }));
    return true;
  };

  return {
    createJd({ title, client, domains, skills, body, status, mustHave, skillsExperience, ...details }) {
      const at = env.now();
      const code = nextCode(get().jds, at);
      const jd: Jd = {
        id: code.toLowerCase(),
        code,
        title: title.trim(),
        client: client?.trim() ?? '',
        domains,
        skills,
        body,
        status: status ?? 'Draft',
        ...(mustHave ? { mustHave } : {}),
        ...(skillsExperience ? { skillsExperience } : {}),
        // Structured fields from the full-page editor; undefined ones are dropped so old JDs keep their shape.
        ...Object.fromEntries(Object.entries(details).filter(([, v]) => v !== undefined)),
        // The author keeps edit rights on their own JD (see canEditJd).
        createdBy: actorOf(get),
        createdAt: at,
        updatedAt: at,
      };
      set((s) => ({ jds: [jd, ...s.jds] }));
      logAudit(set, get, at, { type: 'jd_created', jdId: jd.id, detail: `JD created: ${jd.code} ${jd.title} (${jd.status})` });
      return jd;
    },

    updateJd(id, patch) {
      const before = get().jds.find((j) => j.id === id);
      const req = (jd: Jd) => JSON.stringify(jdRequirements(jd, get().taxonomy));
      const next = before && { ...before, ...patch };
      // Scores made before a change of the scoring criteria read "scored on the old JD" until re-scored.
      const criteria = before && next && req(before) !== req(next as Jd) ? { criteriaChangedAt: env.now() } : {};
      const ok = touch(id, { ...patch, ...criteria, ...(patch.title !== undefined ? { title: patch.title.trim() } : {}) });
      const jd = get().jds.find((j) => j.id === id);
      if (ok && jd) logAudit(set, get, env.now(), { type: 'jd_updated', jdId: id, detail: `JD edited: ${jd.code} (${Object.keys(patch).join(', ')})` });
      return ok;
    },

    setJdStatus(id, status) {
      const before = get().jds.find((j) => j.id === id)?.status;
      const ok = touch(id, { status });
      if (ok && before !== status) logAudit(set, get, env.now(), { type: 'jd_updated', jdId: id, detail: `JD status: ${before} → ${status}` });
      return ok;
    },

    deleteJd(id) {
      if (!get().jds.some((j) => j.id === id)) return { ok: false, reason: 'not_found' };
      const jobs = get().jobs.filter((j) => j.jdId === id).length;
      if (jobs > 0) return { ok: false, reason: 'in_use', jobs };
      const jd = get().jds.find((j) => j.id === id)!;
      set((s) => ({ jds: s.jds.filter((j) => j.id !== id) }));
      logAudit(set, get, env.now(), { type: 'jd_deleted', jdId: id, detail: `JD deleted: ${jd.code} ${jd.title}` });
      return { ok: true };
    },
  };
}
