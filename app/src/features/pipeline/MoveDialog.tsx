import { useStageName } from './jobStageContext';
import { useEffect, useState } from 'react';
import { Modal } from '../../components/Modal';
import { REJECT_CODES } from '../../domain/pipelineConfig';
import type { RejectCode, Stage } from '../../domain/types';
import { useT } from '../../i18n/i18n';
import { FIELD } from '../../components/ui';

type Props = {
  open: boolean;
  name: string;
  to: Stage;
  /** Shows "Email the candidate" when this stage has a template and the candidate has an address. */
  canEmail?: boolean;
  /** Stage email setting (Pipeline settings): `auto` ticks the email box already. */
  emailMode?: 'ask' | 'auto';
  /** Name of the template the email uses, shown under the checkbox. */
  emailTemplate?: string;
  /** Moving one card into an interview-type stage: offers "Schedule the interview now" (opens the schedule dialog after the move). */
  canSchedule?: boolean;
  /** Whether that box starts ticked (on when the card has no upcoming round for the stage yet). */
  scheduleDefault?: boolean;
  /** Rejected / Withdrawn: the card's upcoming rounds ("Phỏng vấn quản lý · Fri 04/12 · 15:30"); bulk moves pass the total as `upcomingCount`. */
  upcoming?: string[];
  upcomingCount?: number;
  /** "Cancel N upcoming interviews" (controlled by the caller, ticked by default). */
  cancelUpcoming?: boolean;
  onCancelUpcomingChange?: (on: boolean) => void;
  onCancel: () => void;
  onConfirm: (note: string, notify: boolean, code?: RejectCode, schedule?: boolean) => void;
};


/**
 * Every stage move asks for a note (optional). Rejecting asks for a reason category, plus a note when the category is "Other".
 * `name` may be a single candidate or "N candidates" for a bulk move. Cancel leaves the cards where they were.
 */
export function MoveDialog({ open, name, to, canEmail = false, emailMode = 'ask', emailTemplate, canSchedule = false, scheduleDefault = false, upcoming = [], upcomingCount, cancelUpcoming = true, onCancelUpcomingChange, onCancel, onConfirm }: Props) {
  const t = useT();
  const label = useStageName();
  const [note, setNote] = useState('');
  const [notify, setNotify] = useState(false);
  const [code, setCode] = useState<RejectCode | ''>('');
  const [schedule, setSchedule] = useState(false);
  useEffect(() => {
    if (open) {
      setNote('');
      setNotify(emailMode === 'auto');
      setCode('');
      setSchedule(scheduleDefault);
    }
  }, [open, emailMode, scheduleDefault]);
  const trimmed = note.trim();
  const reject = to === 'rejected';
  const blocked = reject && (!code || (code === 'other' && !trimmed));

  return (
    <Modal
      open={open}
      title={reject ? t('pipeline.reject.title') : t('pipeline.move.title', { stage: label(to) })}
      onClose={onCancel}
      footer={
        <>
          {/* Say what still blocks Reject instead of only greying the button out. */}
          {blocked && <span className="mr-auto text-xs text-ink-muted">{t(!code ? 'pipeline.reject.needCode' : 'pipeline.reject.needReason')}</span>}
          <button onClick={onCancel} className="px-4 py-2 text-sm font-medium border border-line dark:border-dark-line text-ink dark:text-white rounded-lg hover:border-primary/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            disabled={blocked}
            onClick={() => onConfirm(trimmed, canEmail && notify, reject && code ? code : undefined, canSchedule && schedule)}
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${reject ? 'bg-red-500 hover:bg-red-600' : 'bg-primary hover:bg-primary-hover'}`}
          >
            {t(reject ? 'pipeline.reject.confirm' : 'pipeline.move.confirm')}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {(() => {
          const desc = t(reject ? 'pipeline.reject.desc' : 'pipeline.move.desc', { name, stage: label(to) });
          // Move: one line, cut with "…" if a long name would wrap; the full text is in the tooltip.
          return <p className={`text-ink-muted ${reject ? '' : 'whitespace-nowrap truncate'}`} title={reject ? undefined : desc}>{desc}</p>;
        })()}
        {reject && (
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-ink-muted"><label htmlFor="reject-code">{t('pipeline.reject.category')}</label><span aria-hidden="true" className="text-red-500"> *</span></span>
            <select id="reject-code" className={FIELD} value={code} onChange={(e) => setCode(e.target.value as RejectCode | '')}>
              <option value="">{t('pipeline.reject.pick')}</option>
              {REJECT_CODES.map((c) => <option key={c} value={c}>{t(`reject.${c}`)}</option>)}
            </select>
          </div>
        )}
        <div className="flex flex-col gap-1">
          {/* Move: no visible label, the placeholder says what to write; screen readers still get "Note". */}
          {reject && <span className="text-xs font-semibold text-ink-muted"><label htmlFor="move-note">{t(code === 'other' ? 'pipeline.reject.reason' : 'pipeline.reject.detail')}</label>{code === 'other' && <span aria-hidden="true" className="text-red-500"> *</span>}</span>}
          <textarea
            id="move-note"
            aria-label={reject ? undefined : t('pipeline.move.note')}
            rows={3}
            autoFocus
            className={FIELD}
            placeholder={t(reject ? 'pipeline.reject.placeholder' : 'pipeline.move.placeholder')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        {canEmail && (
          <div className="flex flex-col gap-0.5">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
              {emailMode === 'auto' ? t('pipeline.move.notifyAuto') : t(reject ? 'pipeline.move.notifyReject' : 'pipeline.move.notify')}
            </label>
            {emailTemplate && <span className="pl-6 text-xs text-ink-muted">{t('pipeline.move.notifyTemplate', { template: emailTemplate })}</span>}
          </div>
        )}
        {(upcomingCount ?? upcoming.length) > 0 && (
          <div className="flex flex-col gap-0.5" data-testid="cancel-upcoming">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={cancelUpcoming} onChange={(e) => onCancelUpcomingChange?.(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
              {t('pipeline.reject.cancelRounds', { n: upcomingCount ?? upcoming.length })}
            </label>
            {upcoming.length > 0 && (
              <ul className="pl-6 text-xs text-ink-muted list-disc list-inside">
                {upcoming.map((u) => <li key={u}>{u}</li>)}
              </ul>
            )}
            <span className="pl-6 text-xs text-ink-muted">{t('pipeline.reject.cancelRoundsHint')}</span>
          </div>
        )}
        {canSchedule && (
          <div className="flex flex-col gap-0.5">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
              {t('pipeline.move.schedule')}
            </label>
            <span className="pl-6 text-xs text-ink-muted">{t('pipeline.move.scheduleHint')}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
