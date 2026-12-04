import type { Application, Interview, PanelMail } from './types';

/** Link in the panel's email that opens this round's scorecard in My interviews (sign-in first when needed). */
export function scorecardLink(origin: string, appId: string, interviewId: string): string {
  return `${origin}/my-interviews?app=${encodeURIComponent(appId)}&round=${encodeURIComponent(interviewId)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local "YYYY-MM-DDTHH:mm" plus minutes, as an iCalendar floating local time (YYYYMMDDTHHmmss). */
function icsTime(at: string, plusMin = 0): string {
  const [d, t] = at.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.slice(0, 5).split(':').map(Number);
  const x = new Date(Date.UTC(y, mo - 1, da, h, mi + plusMin));
  return `${x.getUTCFullYear()}${pad(x.getUTCMonth() + 1)}${pad(x.getUTCDate())}T${pad(x.getUTCHours())}${pad(x.getUTCMinutes())}00`;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

/**
 * Calendar file for the round. One UID per round and a SEQUENCE that grows with every email, so a reschedule
 * replaces the entry already in Google / Outlook Calendar and a cancellation removes it.
 */
export function interviewIcs(iv: Interview, opts: { title: string; description: string; tzid?: string }): string {
  const mails = iv.panelMail ?? [];
  const cancelled = iv.status === 'cancelled';
  const tz = iv.timeZone ?? opts.tzid;
  const stamp = (at: string, plus = 0) => (tz ? `;TZID=${tz}:${icsTime(at, plus)}` : `:${icsTime(at, plus)}`);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//InTalent//Interviews//EN',
    `METHOD:${cancelled ? 'CANCEL' : 'REQUEST'}`,
    'BEGIN:VEVENT',
    `UID:${iv.id}@intalent`,
    `SEQUENCE:${Math.max(0, mails.length - 1)}`,
    `DTSTART${stamp(iv.at)}`,
    `DTEND${stamp(iv.at, iv.durationMin)}`,
    `SUMMARY:${esc(opts.title)}`,
    `DESCRIPTION:${esc(opts.description)}`,
    ...(iv.place ? [`LOCATION:${esc(iv.place)}`] : []),
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/** Hours before a round its panel is reminded, and after it those without a scorecard are reminded. */
export const REMINDER_HOURS = 24;
const HOUR = 3_600_000;

/** Emails that set the round's time (the latest one restarts the "24 hours before" reminder after a reschedule). */
const isScheduleMail = (m: PanelMail) => m.kind === 'invite' || m.kind === 'update';

/**
 * Reminders now due for an application's rounds (pure; the store records them). Each is stamped with the time it
 * fell due, as a mail server running on time would have sent it: one "24 hours before" reminder per scheduled time,
 * and one scorecard reminder per round to the members still owing one 24 hours after it started.
 */
export function dueReminders(app: Pick<Application, 'interviews'>, now: number): { interviewId: string; mail: PanelMail }[] {
  const out: { interviewId: string; mail: PanelMail }[] = [];
  for (const iv of app.interviews ?? []) {
    if (iv.status === 'cancelled') continue;
    const start = Date.parse(iv.at);
    if (Number.isNaN(start)) continue;
    const mails = iv.panelMail ?? [];
    const lastSchedule = [...mails].reverse().find(isScheduleMail);
    const before = start - REMINDER_HOURS * HOUR;
    const reminded = mails.some((m) => m.kind === 'reminder' && (!lastSchedule || m.at >= lastSchedule.at));
    // Booked (or moved) less than 24 hours ahead: the invitation itself is the reminder.
    const lateBooking = !!lastSchedule && Date.parse(lastSchedule.at) >= before;
    if (iv.status === 'scheduled' && now >= before && now < start && !reminded && !lateBooking) {
      out.push({ interviewId: iv.id, mail: { kind: 'reminder', to: [...iv.interviewers], at: new Date(before).toISOString() } });
    }
    const after = start + REMINDER_HOURS * HOUR;
    const owed = iv.interviewers.filter((u) => !iv.scorecards.some((c) => c.by === u));
    if (now >= after && owed.length && !mails.some((m) => m.kind === 'scorecard')) {
      out.push({ interviewId: iv.id, mail: { kind: 'scorecard', to: owed, at: new Date(after).toISOString() } });
    }
  }
  return out;
}
