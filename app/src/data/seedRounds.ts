import { evaluateApplication, requirementsForJob } from '../domain/aiEvaluation';
import { inappsProcess } from '../domain/rounds';
import { interviewTime } from '../domain/hiring';
import type { Activity, Application, Candidate, DemoState, Interview, Scorecard, SentEmail, Stage, StageHistoryEntry } from '../domain/types';

/*
 * HR feedback #4 demo: two jobs run the InApps process (Screening → Assessment → Technical Interview → Manager Interview
 * → Offer), and their applicants carry rounds tied to those stages with Đạt / Không đạt results, so the round trail,
 * the result badges and the Dashboard pass rates show real examples.
 *
 * Timing is fixed to a stable anchor (the start of today, local time) and counted in working days at round hours
 * (09:00, 10:00, 14:00, 15:30…), so a reload the same day shows the same times: past rounds sit days apart and ended
 * before today, upcoming rounds are on the next working days, nothing falls on a weekend, scorecards and results come
 * after their round, every stage the card passed is in its history, and no interviewer is booked twice at once.
 * Runs after the flow detail and draws no rng, so every other seeded figure stays the same.
 */
export const INAPPS_DEMO_JOBS = ['job-8', 'job-9'];

const MIN = 60_000;
const HOUR = 60 * MIN;
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (ms: number) => new Date(ms).toISOString();
/** Local "YYYY-MM-DDTHH:mm", the zone-less stamp interviews use. */
const stamp = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const weekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/** Local midnight of working day `n` from today (0 = today, or the last working day when today is a weekend). */
export function workday(now: number, n: number): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  while (weekend(d)) d.setDate(d.getDate() - 1);
  for (let k = n; k !== 0; ) {
    d.setDate(d.getDate() + Math.sign(k));
    if (!weekend(d)) k -= Math.sign(k);
  }
  return d;
}
/** Working day `n` at hh:mm (local), in ms. */
const wd = (now: number, n: number, h: number, m = 0) => {
  const d = workday(now, n);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};

/** Titles that fit each demo job, so its applicants read as frontend / backend developers. */
const FITS: Record<string, RegExp> = { 'job-8': /front|full.?stack|web|react/i, 'job-9': /back|node|full.?stack/i };

type RoundStage = 'assessment' | 'interview' | 'final_interview';
// Round names are free text kept on the interview (activity log, e-mails); the board and cards show the job's column
// names instead (roundLabel). English here, like the rest of the seeded activity text, so the EN UI is not mixed.
const ROUND: Record<RoundStage, { name: string; panel: string[]; mode: Interview['mode']; place: string; min: number; hours: [number, number][] }> = {
  // The test, sat online and marked by the Interviewer account.
  assessment: { name: 'Assessment', panel: ['u-quang'], mode: 'online', place: 'https://meet.example.com/intalent', min: 90, hours: [[9, 0], [10, 0], [14, 0], [15, 30], [11, 0], [16, 0]] },
  // Held by the tech interviewer with the job's hiring manager (see roundOf).
  interview: { name: 'Technical Interview', panel: ['u-quang', 'u-nam'], mode: 'online', place: 'https://meet.example.com/intalent', min: 60, hours: [[9, 0], [14, 0], [10, 30], [15, 30], [13, 0]] },
  // Held by the job's hiring manager (see roundOf).
  final_interview: { name: 'Manager Interview', panel: ['u-thu'], mode: 'onsite', place: 'Meeting room 1', min: 60, hours: [[10, 0], [15, 30], [14, 0], [9, 0], [16, 0]] },
};

/**
 * Working-day offsets of each step, counted from the day the card was added (step 0). A stage is entered at a fixed
 * hour; its round runs the next working day; the card moves on the working day after the result.
 */
const STEP = { new: 0, screening: 1, assessment: 2, testRound: 3, interview: 4, techRound: 5, final_interview: 6, rejected: 6, managerRound: 7, offer: 8, hired: 10 } as const;
/** The stages a card has walked through to reach `stage`. */
const PATH: Partial<Record<Stage, Stage[]>> = {
  final_interview: ['new', 'screening', 'assessment', 'interview', 'final_interview'],
  offer: ['new', 'screening', 'assessment', 'interview', 'final_interview', 'offer'],
  hired: ['new', 'screening', 'assessment', 'interview', 'final_interview', 'offer', 'hired'],
  // Turned down after the technical interview.
  rejected: ['new', 'screening', 'assessment', 'interview', 'rejected'],
};
/** Hour each stage is entered at. */
const ENTER: Partial<Record<Stage, [number, number]>> = {
  new: [9, 15], screening: [10, 30], assessment: [11, 0], interview: [9, 30], final_interview: [9, 30], offer: [10, 0], hired: [15, 0], rejected: [10, 0],
};
/** Working days ago the card entered its current stage (≥ 2, so "days in this stage" is never 0). */
const AGO: Partial<Record<Stage, number>> = { final_interview: 2, offer: 2, hired: 3, rejected: 2 };

const card = (by: string, at: number, yes: boolean, note: string): Scorecard => ({
  by, at: iso(at), recommendation: yes ? 'yes' : 'no', note,
  scores: yes ? { technical: 4, communication: 4, problem: 4, culture: 4 } : { technical: 2, communication: 3, problem: 2, culture: 3 },
});

type Busy = { who: string; start: number; end: number };
const overlaps = (busy: Busy[], panel: string[], start: number, end: number) =>
  busy.some((b) => panel.includes(b.who) && b.start < end && start < b.end);
const busyOf = (iv: Pick<Interview, 'at' | 'durationMin' | 'interviewers' | 'status'>): Busy[] => {
  if (iv.status === 'cancelled') return [];
  const start = new Date(iv.at).getTime();
  return iv.interviewers.map((who) => ({ who, start, end: start + iv.durationMin * MIN }));
};

/**
 * `only`: rebuild just these cards (the backfill passes the untouched ones); others on the two jobs are left as they are.
 * `respectOthers`: the interviewers' bookings on the other cards count as busy time (on by default with `only`).
 */
export function withInappsRounds(s: DemoState, now: number, only?: (a: Application) => boolean, respectOthers = !!only): DemoState {
  const jobs = s.jobs.map((j) => (INAPPS_DEMO_JOBS.includes(j.id) ? { ...j, ...inappsProcess('vi', j) } : j));
  const rebuild = (a: Application) => INAPPS_DEMO_JOBS.includes(a.jobId) && (!only || only(a));
  const targets = s.applications.filter(rebuild);
  if (targets.length === 0) return { ...s, jobs };

  // Interviewers' existing bookings elsewhere, so no demo round lands on top of them.
  // The seed leaves this off (its clock-relative rounds elsewhere are moved around these by withoutClashes, which keeps
  // these times stable all day); a backfill turns it on, since a save's other rounds are never moved.
  const busy: Busy[] = respectOthers ? s.applications.filter((a) => !rebuild(a)).flatMap((a) => (a.interviews ?? []).flatMap(busyOf)) : [];

  // ---- Fitting candidates: a card whose candidate does not fit the job gets the next unused developer instead.
  const taken = new Set(s.applications.filter((a) => INAPPS_DEMO_JOBS.includes(a.jobId) || a.id.startsWith('app-demo-')).map((a) => a.candidateId));
  const swap = new Map<string, Candidate>();
  for (const a of targets) {
    const fit = FITS[a.jobId];
    const current = s.candidates.find((c) => c.id === a.candidateId);
    if (!fit || !current || fit.test(current.title)) continue;
    const next = s.candidates.find((c) => !taken.has(c.id) && fit.test(c.title) && !c.anonymizedAt);
    if (!next) continue;
    taken.add(next.id);
    swap.set(a.id, next);
  }

  const acts: Activity[] = [];
  const emailEdits = new Map<string, (e: SentEmail) => SentEmail | null>();
  const actEdits = new Map<string, (x: Activity) => Activity | null>();
  const counters: Record<string, number> = {};
  let alt = 0;
  // Assessment cards take turns, by their place among all the two jobs' Assessment cards (rebuilt or not, so a
  // backfill that rebuilds a few cards gives each the same case as the seed): a test moved to a new time (Đổi lịch,
  // still upcoming); once, a test that ran on the last working day and waits for its Đạt / Không đạt (nothing later
  // booked yet); the others passed the test (Đạt recorded) and moved on to Technical Interview, booked for the coming days.
  type Variant = 'rescheduled' | 'awaiting' | 'passed';
  const variants = new Map<string, Variant>();
  // A card this demo already moved on to Technical Interview counts in its old place (so rebuilding the demo's own
  // output, as a backfill on a fresh save does, gives every card the same case again).
  // A pre-InApps save's card in the interview column (no round tied to a stage yet) counts in the same place.
  const movedOn = (a: Application) => a.stage === 'interview'
    && (a.history.map((h) => h.stage).join() === 'new,screening,assessment,interview' || !(a.interviews ?? []).some((iv) => iv.stage));
  s.applications.filter((a) => INAPPS_DEMO_JOBS.includes(a.jobId) && (a.stage === 'assessment' || movedOn(a))).forEach((a, k) => {
    variants.set(a.id, k % 2 === 0 ? 'rescheduled' : k === 1 ? 'awaiting' : 'passed');
  });

  const applications = s.applications.map((orig): Application => {
    if (!rebuild(orig)) return orig;
    const stage: Stage = variants.has(orig.id) ? 'assessment' : orig.stage;
    const key = `${orig.jobId}:${stage}`;
    const idx = (counters[key] = (counters[key] ?? -1) + 1);
    const fresh = swap.get(orig.id);
    const job = jobs.find((j) => j.id === orig.jobId)!;
    let a: Application = orig;
    if (fresh) {
      const prev = orig.aiEvaluations?.[orig.aiEvaluations.length - 1];
      const evaluation = evaluateApplication(fresh, requirementsForJob(job, s.jds, s.taxonomy), prev?.at ?? orig.addedAt, prev?.id ?? `ai-${orig.id}`);
      a = { ...orig, candidateId: fresh.id, aiEvaluations: [evaluation] };
    }
    const id = (n: number) => `int-${a.id}-r${n}`;
    const log = (type: Activity['type'], by: string, at: number, detail: string) =>
      acts.push({ type, candidateId: a.candidateId, applicationId: a.id, jobId: a.jobId, by, at: iso(at), detail });

    /** Books a round on working day `day` at the first of its round hours where the whole panel is free. */
    /**
     * The round with its real panel: the Manager Interview is held by the job's own hiring manager, the Technical
     * Interview by the tech interviewer with that hiring manager.
     */
    const roundOf = (stage: RoundStage) => {
      const r = ROUND[stage];
      if (stage === 'assessment' || !job.hiringManager) return r;
      return { ...r, panel: stage === 'final_interview' ? [job.hiringManager] : ['u-quang', job.hiringManager].filter((u, i, all) => all.indexOf(u) === i) };
    };
    const place = (stage: RoundStage, day: number, pick: number) => {
      const r = roundOf(stage);
      // Same working day only, so the round stays between entering its column and moving on.
      for (let k = 0; k < r.hours.length; k++) {
        const [h, m] = r.hours[(pick + k) % r.hours.length];
        const start = wd(now, day, h, m);
        if (!overlaps(busy, r.panel, start, start + r.min * MIN)) return start;
      }
      const [h, m] = r.hours[pick % r.hours.length];
      return wd(now, day, h, m);
    };
    const round = (n: number, stage: RoundStage, start: number, status: Interview['status'], bookedAt: number, result?: 'pass' | 'fail'): Interview => {
      const r = roundOf(stage);
      const end = start + r.min * MIN;
      const yes = result !== 'fail';
      const iv: Interview = {
        id: id(n), round: r.name, stage, at: stamp(start), durationMin: r.min, mode: r.mode, place: r.place,
        interviewers: r.panel, status, createdBy: a.addedBy,
        // Each interviewer sends their card within the hour or two after the round ends.
        scorecards: status === 'done' ? r.panel.map((by, i) => card(by, end + (i + 1) * 40 * MIN, yes, yes ? 'Đạt yêu cầu vòng này.' : 'Chưa đạt yêu cầu kỹ thuật cho level này.')) : [],
        ...(result ? { result: { outcome: result, by: 'u-tien', at: iso(end + 2 * HOUR) } } : {}),
      };
      busy.push(...busyOf(iv));
      log('interview_scheduled', a.addedBy, bookedAt, `${iv.round} scheduled for ${interviewTime(iv.at)}`);
      for (const sc of iv.scorecards) log('scorecard_submitted', sc.by, Date.parse(sc.at), `Scorecard for ${iv.round}: ${sc.recommendation}`);
      if (iv.result) log('round_result', iv.result.by, Date.parse(iv.result.at), `${iv.round}: ${iv.result.outcome === 'pass' ? 'passed' : 'failed'}`);
      return iv;
    };

    const pick = idx + alt;
    const variant = stage === 'assessment' ? variants.get(orig.id) ?? 'rescheduled' : undefined;
    if (stage === 'assessment') alt++;
    // The card's column after the rebuild (a "passed" Assessment card now sits in Technical Interview).
    const finalStage: Stage = variant === 'passed' ? 'interview' : stage;

    // ---- The card's timeline: which stages it entered when (working-day offsets from today).
    const steps: [Stage, number][] = (() => {
      const path = PATH[stage];
      if (path) {
        const w0 = -(AGO[stage]! + (idx % 2)) - STEP[stage as keyof typeof STEP];
        return path.map((st) => [st, w0 + STEP[st as keyof typeof STEP]] as [Stage, number]);
      }
      if (stage === 'screening') return [['new', -5 - idx], ['screening', -3 - idx]];
      // Entered Assessment two working days ago, the test ran yesterday: a fresh "waiting for the result", not a week-old one.
      if (variant === 'awaiting') return [['new', -6], ['screening', -4], ['assessment', -2]];
      // Test the working day after entering, Đạt the same day, into Technical Interview the working day after.
      if (variant === 'passed') return [['new', -9 - idx], ['screening', -7 - idx], ['assessment', -4 - idx], ['interview', -2 - idx]];
      if (stage === 'assessment') return [['new', -9 - idx], ['screening', -7 - idx], ['assessment', -4 - idx]];
      if (stage === 'new') return [['new', -2 - idx]];
      // Any other stage keeps its seeded history.
      return [];
    })();
    if (steps.length === 0) return a;
    const enter = (st: Stage, day: number) => {
      const [h, m] = ENTER[st] ?? [10, 0];
      return wd(now, day, h, m);
    };
    const dayOf = (st: Stage) => steps.find(([x]) => x === st)?.[1];
    const firstBy = a.history[0]?.by ?? a.addedBy;
    const history: StageHistoryEntry[] = steps.map(([st, day], i) => ({ stage: st, at: iso(enter(st, day)), by: i === 0 ? firstBy : a.addedBy }));
    const added = Date.parse(history[0].at);
    const entered = Date.parse(history[history.length - 1].at);

    // ---- Rounds.
    let interviews: Interview[] | undefined = a.interviews;
    if (PATH[stage]) {
      const w0 = dayOf('new')!;
      const booked = (st: Stage) => enter(st, dayOf(st)!) + HOUR;
      interviews = [round(1, 'assessment', place('assessment', w0 + STEP.testRound, pick), 'done', booked('assessment'), 'pass')];
      if (stage === 'rejected') interviews.push(round(2, 'interview', place('interview', w0 + STEP.techRound, pick), 'done', booked('interview'), 'fail'));
      else {
        interviews.push(round(2, 'interview', place('interview', w0 + STEP.techRound, pick), 'done', booked('interview'), 'pass'));
        interviews.push(stage === 'final_interview'
          ? round(3, 'final_interview', place('final_interview', 1 + (idx % 2), pick), 'scheduled', booked('final_interview'))
          : round(3, 'final_interview', place('final_interview', w0 + STEP.managerRound, pick), 'done', booked('final_interview'), 'pass'));
      }
    } else if (stage === 'assessment') {
      const iDay = dayOf('assessment')!;
      if (variant === 'rescheduled') {
        // The old slot is history, not a booking: a fixed round hour today (no busy check, so a backfill that rebuilds
        // the card around other bookings gives the same time as the seed).
        const [fh, fm] = ROUND.assessment.hours[(pick + 2) % ROUND.assessment.hours.length];
        const from = wd(now, 0, fh, fm);
        const iv = round(1, 'assessment', place('assessment', 1, pick), 'scheduled', enter('assessment', iDay) + HOUR);
        log('interview_rescheduled', a.addedBy, wd(now, -1, 16, 30), `${iv.round} rescheduled: ${interviewTime(stamp(from))} → ${interviewTime(iv.at)}`);
        interviews = [{ ...iv, rescheduledFrom: stamp(from) }];
      } else if (variant === 'awaiting') {
        // Scored ("Nên tuyển") but no Đạt / Không đạt yet, and no later round booked before that decision.
        interviews = [round(1, 'assessment', place('assessment', -1, pick), 'done', enter('assessment', iDay) + HOUR)];
      } else {
        // Đạt recorded on the test, then moved to Technical Interview, booked for the coming days.
        const test = round(1, 'assessment', place('assessment', iDay + 1, pick), 'done', enter('assessment', iDay) + HOUR, 'pass');
        const tDay = dayOf('interview')!;
        interviews = [test, round(2, 'interview', place('interview', 2, pick), 'scheduled', enter('interview', tDay) + HOUR)];
      }
    } else {
      // New / Screening: no rounds yet (any the old seed had booked go).
      interviews = undefined;
    }

    // ---- Offer and hand-off follow the timeline too.
    const offerAt = dayOf('offer') !== undefined ? enter('offer', dayOf('offer')!) : undefined;
    const hiredAt = dayOf('hired') !== undefined ? enter('hired', dayOf('hired')!) : undefined;
    const offer = a.offer && offerAt !== undefined ? {
      ...a.offer, updatedAt: iso(offerAt + 2 * HOUR), ...(a.offer.sentAt ? { sentAt: iso(offerAt + 2 * HOUR) } : {}),
      ...(a.offer.respondedAt ? { respondedAt: iso((hiredAt ?? offerAt + 3 * HOUR) - HOUR) } : {}),
    } : a.offer;
    const handoff = a.handoff && hiredAt !== undefined ? { ...a.handoff, at: iso(wd(now, dayOf('hired')! + 1, 10, 0)) } : a.handoff;

    // ---- The card's other records move with it: added / AI / offer / hand-off activities and its emails.
    const oldName = s.candidates.find((c) => c.id === orig.candidateId)?.name ?? '';
    const newName = fresh?.name;
    const rename = (text: string) => (newName && oldName ? text.split(oldName).join(newName) : text);
    const keepIds = new Set((interviews ?? []).map((iv) => iv.id));
    const mailAt = new Map<string, string | null>();
    emailEdits.set(a.id, (e) => {
      // Invitations for rounds this card no longer has go, with their log line.
      if (e.interviewId && !keepIds.has(e.interviewId)) {
        mailAt.set(`${e.at}|${e.subject}`, null);
        return null;
      }
      const when = e.templateId === 'email-application-received' ? added + MIN
        : e.templateId === 'email-offer' && offer?.sentAt ? Date.parse(offer.sentAt)
        : e.templateId === 'email-stage-update' && dayOf('screening') !== undefined ? enter('screening', dayOf('screening')!) + 30 * MIN
        : Date.parse(e.at);
      const next = { ...e, candidateId: a.candidateId, ...(fresh?.email ? { to: fresh.email } : {}), subject: rename(e.subject), body: rename(e.body), at: iso(when) };
      mailAt.set(`${e.at}|${e.subject}`, next.at);
      return next;
    });
    actEdits.set(a.id, (x) => {
      if (['interview_scheduled', 'interview_cancelled', 'interview_rescheduled', 'scorecard_submitted', 'round_result', 'round_result_changed', 'stage_changed'].includes(x.type)) return null;
      const base = { ...x, candidateId: a.candidateId };
      if (x.type === 'added_to_pipeline') return { ...base, at: iso(added) };
      if (x.type === 'ai_evaluated') {
        const ev = a.aiEvaluations?.[a.aiEvaluations.length - 1];
        return { ...base, at: iso(added + 2 * MIN), ...(fresh && ev ? { detail: `AI evaluation v1: ${ev.score}` } : {}) };
      }
      if (x.type === 'offer_updated' && offerAt !== undefined) {
        const at = x.detail === 'Offer created' ? offerAt + HOUR : x.detail === 'Offer sent' ? offerAt + 2 * HOUR : offer?.respondedAt ? Date.parse(offer.respondedAt) : offerAt + 3 * HOUR;
        return { ...base, at: iso(at) };
      }
      if (x.type === 'handed_off' && handoff) return { ...base, at: handoff.at };
      if (x.type === 'email_sent') {
        const subject = x.detail.replace(/^Email sent: /, '');
        const moved = mailAt.get(`${x.at}|${subject}`);
        if (moved === null) return null;
        return moved === undefined ? base : { ...base, at: moved, detail: rename(x.detail) };
      }
      return base;
    });

    const { interviews: _drop, ...rest } = a;
    return {
      ...rest,
      stage: finalStage,
      addedAt: iso(added),
      stageEnteredAt: iso(entered),
      history,
      ...(interviews ? { interviews } : {}),
      ...(offer ? { offer } : {}),
      ...(handoff ? { handoff } : {}),
      ...(a.aiEvaluations?.length ? { aiEvaluations: a.aiEvaluations.map((ev, i, all) => (i === all.length - 1 ? { ...ev, at: iso(added + 2 * MIN) } : ev)) } : {}),
    };
  });

  // Emails first (the email_sent lines are matched to their email's new time).
  const emails = s.emails.flatMap((e) => {
    const edit = e.applicationId ? emailEdits.get(e.applicationId) : undefined;
    if (!edit) return [e];
    const next = edit(e);
    return next ? [next] : [];
  });
  const activities = s.activities.flatMap((x) => {
    const edit = x.applicationId ? actEdits.get(x.applicationId) : undefined;
    if (!edit) return [x];
    const next = edit(x);
    return next ? [next] : [];
  });
  return {
    ...s,
    jobs,
    applications,
    emails,
    activities: [...activities, ...acts].sort((x, y) => x.at.localeCompare(y.at)),
  };
}
