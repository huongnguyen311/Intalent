import { interviewTime } from '../domain/hiring';
import type { Application, DemoState, Interview } from '../domain/types';

/*
 * Last pass over the demo seed's interviews: no interview on a weekend, and no interviewer booked twice at the same
 * time. The flow detail books its rounds relative to the load time, so several land on the same hour or a Saturday;
 * this moves the later ones to the nearest free office-hour slot. Past rounds only move earlier (so their scorecards
 * and results stay after them) and upcoming rounds only later (so they stay upcoming). The texts that quote the old
 * time (activity lines, emails) are updated with it. Rounds of `fixed` cards (already placed on free slots) never move.
 * Draws no rng.
 */
const MIN = 60_000;
const HOURS: [number, number][] = [[9, 0], [10, 0], [11, 0], [13, 30], [14, 0], [15, 0], [15, 30], [16, 0]];
const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const weekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

type Busy = { who: string; start: number; end: number };

/** Candidate start times for a round, nearest first: the same day, then working days before (past) or after (upcoming). */
function* slots(orig: Date, past: boolean): Generator<Date> {
  const day = new Date(orig);
  day.setHours(0, 0, 0, 0);
  for (let k = 0; k < 15; k++) {
    if (!weekend(day)) {
      const own = orig.getHours() * 60 + orig.getMinutes();
      const order = [...HOURS].sort((a, b) => Math.abs(a[0] * 60 + a[1] - own) - Math.abs(b[0] * 60 + b[1] - own));
      for (const [h, m] of order) {
        const d = new Date(day);
        d.setHours(h, m, 0, 0);
        yield d;
      }
    }
    day.setDate(day.getDate() + (past ? -1 : 1));
  }
}

export function withoutClashes(s: DemoState, now: number, fixed: (a: Application) => boolean = () => false): DemoState {
  const busy: Busy[] = [];
  const book = (iv: Interview, start: number) => iv.interviewers.forEach((who) => busy.push({ who, start, end: start + iv.durationMin * MIN }));
  const free = (iv: Interview, start: number) => !busy.some((b) => iv.interviewers.includes(b.who) && b.start < start + iv.durationMin * MIN && start < b.end);
  for (const a of s.applications.filter(fixed)) for (const iv of a.interviews ?? []) if (iv.status !== 'cancelled') book(iv, new Date(iv.at).getTime());

  /** app id → [old stamp, new stamp] of each moved round. */
  const moved = new Map<string, [string, string][]>();
  const applications = s.applications.map((a) => {
    if (fixed(a) || !a.interviews?.length) return a;
    let changed = false;
    const interviews = [...a.interviews].sort((x, y) => x.at.localeCompare(y.at)).map((iv) => {
      if (iv.status === 'cancelled') return iv;
      const orig = new Date(iv.at);
      const start = orig.getTime();
      if (!weekend(orig) && free(iv, start)) {
        book(iv, start);
        return iv;
      }
      const past = start < now;
      // A round's scorecards / result must still come after it ends.
      const latestEnd = Math.min(...[...iv.scorecards.map((c) => Date.parse(c.at)), ...(iv.result ? [Date.parse(iv.result.at)] : [])]);
      for (const d of slots(orig, past)) {
        const t = d.getTime();
        if (past ? t > start || t + iv.durationMin * MIN > latestEnd || t >= now : t < start || t < now) continue;
        if (!free(iv, t)) continue;
        book(iv, t);
        changed = true;
        const at = stamp(d);
        moved.set(a.id, [...(moved.get(a.id) ?? []), [iv.at, at]]);
        return { ...iv, at };
      }
      book(iv, start);
      return iv;
    });
    if (!changed) return a;
    const order = new Map(a.interviews.map((iv, i) => [iv.id, i]));
    return { ...a, interviews: interviews.sort((x, y) => order.get(x.id)! - order.get(y.id)!) };
  });
  if (moved.size === 0) return s;

  // Old → new text pairs per app, formatted once (date formatting is the slow part).
  const pairs = new Map([...moved].map(([id, list]) => [id, list.flatMap(([from, to]) => [
    ...(['en', 'vi'] as const).map((lang) => [interviewTime(from, lang), interviewTime(to, lang)] as const),
    [from, to] as const,
  ])]));
  const retime = (appId: string | undefined, text: string) => {
    const list = appId ? pairs.get(appId) : undefined;
    if (!list) return text;
    let out = text;
    for (const [from, to] of list) out = out.split(from).join(to);
    return out;
  };
  return {
    ...s,
    applications,
    activities: s.activities.map((x) => (x.applicationId && moved.has(x.applicationId) ? { ...x, detail: retime(x.applicationId, x.detail) } : x)),
    emails: s.emails.map((e) => (e.applicationId && moved.has(e.applicationId) ? { ...e, subject: retime(e.applicationId, e.subject), body: retime(e.applicationId, e.body) } : e)),
  };
}
