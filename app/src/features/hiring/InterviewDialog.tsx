import { TIMEZONES } from '../../domain/company';
import { useEffect, useState } from 'react';
import { DateHint } from '../../components/DateHint';
import { Modal } from '../../components/Modal';
import { toast } from '../../components/Toast';
import { EMAIL_LANG, interviewTime, localStamp, localTimeZone, TEMPLATE, zoneLabel } from '../../domain/hiring';
import { jobStageLabel, stageEnabled } from '../../domain/pipelineConfig';
import { defaultRoundStage, interviewStagesOf, isBefore } from '../../domain/rounds';
import { FORWARD_STAGES } from '../../domain/stages';
import type { Application, Interview, InterviewMode, Stage } from '../../domain/types';
import { assignableUsers } from '../../domain/users';
import { useLang, useT } from '../../i18n/i18n';
import { me } from '../../store/session';
import { useStore } from '../../store/store';
import { sendTemplate } from './emailVars';
import { useShowNew } from '../../hooks';
import { BTN_GHOST, BTN_PRIMARY, FIELD, Field } from './ui';

const MODES: InterviewMode[] = ['online', 'onsite', 'phone'];
const DURATIONS = [30, 45, 60, 90];
/** The round picker's free-text choice ("Other…"). */
const OTHER = 'other';
/** Above this many people the Interviewers list gets a search box. */
export const PANEL_SEARCH_MIN = 6;

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

/** Tomorrow 10:00 local. */
function defaultSlot(): { date: string; time: string } {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  const [date, time] = localStamp(d).split('T');
  return { date, time };
}

type Props = {
  open: boolean; app: Application; candidateName: string; hasEmail: boolean; onClose: () => void;
  /** Reschedule ("Đổi lịch") this scheduled round instead of creating one: prefilled, saved in place. */
  interview?: Interview;
};

/** Whether scheduling would move the card forward: it still sits before the interview stage. */
export const beforeInterview = (stage: Application['stage']): boolean =>
  FORWARD_STAGES.includes(stage) && FORWARD_STAGES.indexOf(stage) < FORWARD_STAGES.indexOf('interview');

/**
 * Schedule one interview round; optionally emails the invitation (simulated). The round is picked from the job's
 * interview columns ("Phỏng vấn HR", "Phỏng vấn quản lý"…) or typed ("Other…"). A card still before that round moves
 * there too, shown as a checkbox (on by default) so the move is never silent. With `interview` it reschedules that round.
 */
export function InterviewDialog({ open, app, candidateName, hasEmail, onClose, interview }: Props) {
  const t = useT();
  const [lang] = useLang();
  const users = useStore((s) => s.users);
  const job = useStore((s) => s.jobs.find((j) => j.id === app.jobId));
  const applications = useStore((s) => s.applications);
  const jobApps = applications.filter((a) => a.jobId === app.jobId);
  // App-only: the mockup fixture keeps its free-text round field.
  const showNew = useShowNew();
  const roundStages = showNew && job ? interviewStagesOf(job, jobApps) : [];
  const [roundStage, setRoundStage] = useState<Stage | typeof OTHER>(OTHER);
  const [round, setRound] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState(60);
  const [mode, setMode] = useState<InterviewMode>('online');
  const [place, setPlace] = useState('');
  const [panel, setPanel] = useState<string[]>([]);
  const [panelQuery, setPanelQuery] = useState('');
  const [notify, setNotify] = useState(true);
  const [advance, setAdvance] = useState(true);
  const rescheduling = !!interview;
  const picked = roundStage === OTHER ? undefined : roundStage;
  // A free-text round moves the card to the first interview column, like before rounds came from the pipeline.
  const target: Stage = picked ?? 'interview';
  const canAdvance = !rescheduling && (job ? stageEnabled(job, target) && isBefore(job, app.stage, target, jobApps) : beforeInterview(app.stage));
  const [error, setError] = useState('');
  // PRD 3.6: times carry a zone; it starts from the company time zone once one is set in Company settings.
  const companyZone = useStore((s) => s.company?.timezone);
  const [zone, setZone] = useState<string | undefined>(companyZone ?? localTimeZone());

  useEffect(() => {
    if (!open) return;
    setAdvance(true);
    setError('');
    setPanelQuery('');
    setNotify(hasEmail);
    if (interview) {
      // Reschedule: start from the round as it is; an older round without a stage keeps its free-text name.
      const [d, tm = ''] = interview.at.split('T');
      setRoundStage(interview.stage && roundStages.includes(interview.stage) ? interview.stage : OTHER);
      setRound(interview.round);
      setDate(d);
      setTime(tm.slice(0, 5));
      setDuration(interview.durationMin);
      setMode(interview.mode);
      setPlace(interview.place);
      setPanel([...interview.interviewers]);
      setZone(interview.timeZone ?? companyZone ?? localTimeZone());
      return;
    }
    const n = (app.interviews ?? []).filter((i) => i.status !== 'cancelled').length + 1;
    const slot = defaultSlot();
    // Default round: the card's own interview column, else the next one after it in this job's order.
    setRoundStage((job && defaultRoundStage(job, app.stage, jobApps)) || OTHER);
    setRound(t('interview.defaultRound', { n }));
    setDate(slot.date);
    setTime(slot.time);
    setDuration(60);
    setMode('online');
    setPlace('');
    // The job's default panel: hiring manager first, then its interviewers.
    setPanel(job ? [...new Set([job.hiringManager, ...(job.interviewers ?? [])])] : [me()]);
    setZone(companyZone ?? localTimeZone());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (id: string) => setPanel((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const save = () => {
    // A picked round is stored with the job's name for it (kept for display) and its stage.
    const name = picked ? jobStageLabel(job, picked, lang) : round;
    if (!name.trim() || !date || !time) return setError(t('interview.err.required'));
    if (panel.length === 0) return setError(t('interview.err.panel'));
    const input = {
      round: name, at: `${date}T${time}`, durationMin: duration, mode, place, interviewers: panel,
      ...(zone ? { timeZone: zone } : {}), ...(picked ? { stage: picked } : {}),
    };
    if (interview) {
      const moved = useStore.getState().rescheduleInterview(app.id, interview.id, input, me());
      if (!moved) return setError(t('interview.err.required'));
      // The candidate hears about a new time (with the old one); a room or panel change alone sends nothing.
      const mailed = notify && moved.at !== interview.at && sendTemplate(TEMPLATE.reschedule, app.id, me(), EMAIL_LANG, moved);
      toast(t(mailed ? 'interview.toast.rescheduledMailed' : 'interview.toast.rescheduled', { name: candidateName }));
      onClose();
      return;
    }
    const iv = useStore.getState().scheduleInterview(app.id, input, me(), { advance: canAdvance && advance });
    if (!iv) return setError(t('interview.err.required'));
    const mailed = notify && sendTemplate(TEMPLATE.interview, app.id, me(), EMAIL_LANG, iv);
    toast(t(mailed ? 'interview.toast.scheduledMailed' : 'interview.toast.scheduled', { name: candidateName }));
    onClose();
  };

  return (
    <Modal
      open={open}
      wide
      title={t(rescheduling ? 'interview.reschedule.title' : 'interview.schedule')}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={BTN_GHOST}>{t('common.cancel')}</button>
          <button onClick={save} className={BTN_PRIMARY}>{t(rescheduling ? 'interview.reschedule.save' : 'interview.save')}</button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {roundStages.length > 0 ? (
          <div className={roundStage === OTHER ? 'grid grid-cols-2 gap-3' : ''}>
            <Field id="iv-round-stage" label={t('interview.round')}>
              <select id="iv-round-stage" className={FIELD} value={roundStage} onChange={(e) => setRoundStage(e.target.value as Stage | typeof OTHER)}>
                {roundStages.map((s) => <option key={s} value={s}>{jobStageLabel(job, s, lang)}</option>)}
                <option value={OTHER}>{t('interview.round.other')}</option>
              </select>
            </Field>
            {roundStage === OTHER && (
              <Field id="iv-round" label={t('interview.round.name')}>
                <input id="iv-round" className={FIELD} value={round} onChange={(e) => setRound(e.target.value)} />
              </Field>
            )}
          </div>
        ) : (
          <Field id="iv-round" label={t('interview.round')}>
            <input id="iv-round" className={FIELD} value={round} onChange={(e) => setRound(e.target.value)} />
          </Field>
        )}
        {interview && (
          <p className="text-xs text-ink-muted -mt-2">{t('interview.reschedule.current', { time: interviewTime(interview.at, lang) })}</p>
        )}
        <div className="grid grid-cols-3 gap-3">
          <Field id="iv-date" label={t('interview.date')}>
            <input id="iv-date" type="date" className={FIELD} value={date} onChange={(e) => setDate(e.target.value)} />
            {/* App-only: the native input shows mm/dd/yyyy, which reads as dd/mm in Vietnamese; spell the day out. */}
            {showNew && <DateHint value={date} />}
          </Field>
          <Field id="iv-time" label={t('interview.time')}>
            <input id="iv-time" type="time" aria-describedby="iv-zone" className={FIELD} value={time} onChange={(e) => setTime(e.target.value)} />
            {zone && <p id="iv-zone" className="text-xs text-ink-muted mt-1">{t('interview.zone', { zone: `${zoneLabel(zone, `${date || '2026-01-01'}T${time || '00:00'}`)} · ${zone}` })}</p>}
            {companyZone && (
              <select aria-label={t('company.timezone')} className={`${FIELD} mt-1 !py-1 text-xs`} value={zone} onChange={(e) => setZone(e.target.value)}>
                {[...new Set([zone ?? companyZone, companyZone, ...TIMEZONES])].map((z) => <option key={z} value={z}>{z}</option>)}
              </select>
            )}
          </Field>
          <Field id="iv-duration" label={t('interview.duration')}>
            <select id="iv-duration" className={FIELD} value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
              {[...new Set([...DURATIONS, duration])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{t('interview.minutes', { n: d })}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field id="iv-mode" label={t('interview.mode')}>
            <select id="iv-mode" className={FIELD} value={mode} onChange={(e) => setMode(e.target.value as InterviewMode)}>
              {MODES.map((m) => <option key={m} value={m}>{t(`interview.mode.${m}`)}</option>)}
            </select>
          </Field>
          <div className="col-span-2">
            <Field id="iv-place" label={t(mode === 'online' ? 'interview.link' : mode === 'phone' ? 'interview.phone' : 'interview.place')}>
              <input
                id="iv-place" className={FIELD} value={place} onChange={(e) => setPlace(e.target.value)} placeholder={mode === 'online' ? 'https://meet.example.com/…' : ''}
                aria-describedby={mode === 'online' && !place.trim() ? 'iv-place-hint' : undefined}
              />
              {/* Allowed: the invitation then says the details follow ({{place}} falls back to interview.placeTbc). */}
              {mode === 'online' && !place.trim() && <p id="iv-place-hint" className="text-xs text-ink-muted mt-1">{t('interview.noLinkHint')}</p>}
            </Field>
          </div>
        </div>
        <fieldset>
          <legend className="text-xs font-semibold text-ink-muted mb-2">{t('interview.interviewers')}</legend>
          {(() => {
            const people = assignableUsers(users);
            // App-only: a long staff list gets a search box, with the people already picked kept on top.
            const searchable = showNew && people.length > PANEL_SEARCH_MIN;
            const q = fold(panelQuery.trim());
            const shown = !searchable
              ? people
              : [...people.filter((u) => panel.includes(u.id)), ...people.filter((u) => !panel.includes(u.id) && (!q || fold(`${u.name} ${u.email}`).includes(q)))];
            return (
              <>
                {searchable && (
                  <input
                    type="search"
                    aria-label={t('interview.interviewers.search')}
                    placeholder={t('interview.interviewers.search')}
                    className={`${FIELD} mb-2`}
                    value={panelQuery}
                    onChange={(e) => setPanelQuery(e.target.value)}
                  />
                )}
                <div className={`grid grid-cols-2 gap-2 ${searchable ? 'max-h-48 overflow-y-auto custom-scrollbar' : ''}`}>
                  {shown.map((u) => (
                    <label key={u.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <input type="checkbox" checked={panel.includes(u.id)} onChange={() => toggle(u.id)} className="rounded border-gray-300 text-primary focus:ring-primary" />
                      {u.name}
                    </label>
                  ))}
                </div>
                {searchable && q && shown.length === panel.length && (
                  <p className="text-xs text-ink-muted mt-1">{t('interview.interviewers.none')}</p>
                )}
              </>
            );
          })()}
        </fieldset>
        {canAdvance && (
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={advance} onChange={(e) => setAdvance(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
            {t('interview.advance', { stage: jobStageLabel(job, target, lang) })}
          </label>
        )}
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={notify} disabled={!hasEmail} onChange={(e) => setNotify(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
          {t(!hasEmail ? 'interview.notifyNoEmail' : rescheduling ? 'interview.reschedule.notify' : 'interview.notify')}
        </label>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}
