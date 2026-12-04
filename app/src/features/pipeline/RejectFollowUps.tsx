import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { toast } from '../../components/Toast';
import { TEMPLATE } from '../../domain/hiring';
import type { Application, Candidate } from '../../domain/types';
import { userName } from '../../domain/users';
import { useT } from '../../i18n/i18n';
import { me, useCan } from '../../store/session';
import { useStore } from '../../store/store';
import { EmailComposer } from '../hiring/EmailComposer';
import { BTN_GHOST, BTN_SMALL } from '../hiring/ui';
import { useStageName } from './jobStageContext';

const BANNER = 'mt-3 rounded-lg px-3 py-2 flex flex-wrap items-start gap-2';

/**
 * What still needs a person on a card: a "do not hire" candidate, a rule's rejection waiting for HR (confirm, then
 * maybe email; or undo), and a Hiring Manager's rejection whose email the recruiter has not decided on.
 */
export function RejectFollowUps({ app, candidate }: { app: Application; candidate?: Candidate }) {
  const t = useT();
  const perm = useCan();
  const label = useStageName();
  const users = useStore((s) => s.users);
  const [confirming, setConfirming] = useState(false);
  const [sendMail, setSendMail] = useState(false);
  const [mailing, setMailing] = useState(false);
  const canMail = perm('email.send') && !!candidate?.email?.trim();
  // "HR" here: the recruiting team (they can email candidates); Hiring Managers cannot confirm or undo a rule's rejection.
  const hr = perm('email.send');
  const rejected = app.stage === 'rejected';

  const confirm = () => {
    if (!useStore.getState().confirmAutoReject(app.id, me())) return;
    toast(t('autoReject.confirmed'));
    setConfirming(false);
    if (sendMail && canMail) setMailing(true);
  };
  const undo = () => {
    if (app.autoRejected && useStore.getState().undoAutoReject(app.id, me())) toast(t('autoReject.undone', { stage: label(app.autoRejected.from) }));
  };

  return (
    <>
      {candidate?.doNotHire && (
        <p data-testid="dnh-banner" className={`${BANNER} bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300`}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">block</span>
          <span className="flex-1"><b>{t('card.flag.dnh')}:</b> {candidate.doNotHire.reason}</span>
        </p>
      )}
      {rejected && app.autoRejected && perm('pipeline.move') && (
        <div data-testid="auto-reject-banner" className={`${BANNER} bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200`}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">smart_toy</span>
          <span className="flex-1 min-w-[12rem]">{t('autoReject.banner', { stage: label(app.autoRejected.from) })}</span>
          {/* HR decides (confirm, then maybe email; or undo). A Hiring Manager only sees that it waits for HR. */}
          {hr && (
            <span className="flex gap-2">
              <button type="button" onClick={() => { setSendMail(false); setConfirming(true); }} className={BTN_SMALL}>{t('autoReject.confirm')}</button>
              <button type="button" onClick={undo} className={BTN_SMALL}>{t('autoReject.undo', { stage: label(app.autoRejected.from) })}</button>
            </span>
          )}
        </div>
      )}
      {rejected && !app.autoRejected && app.rejectEmailDue && perm('email.send') && (
        <div data-testid="reject-email-banner" className={`${BANNER} bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200`}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">forward_to_inbox</span>
          <span className="flex-1 min-w-[12rem]">{t('rejectEmail.banner', { who: userName(users, app.rejectEmailDue.by) })}</span>
          <span className="flex gap-2">
            {canMail && <button type="button" onClick={() => setMailing(true)} className={BTN_SMALL}>{t('rejectEmail.send')}</button>}
            <button type="button" onClick={() => useStore.getState().dismissRejectEmail(app.id, me())} className={BTN_SMALL}>{t('rejectEmail.skip')}</button>
          </span>
        </div>
      )}
      <Modal
        open={confirming}
        title={t('autoReject.confirm.title')}
        onClose={() => setConfirming(false)}
        footer={
          <>
            <button type="button" onClick={() => setConfirming(false)} className={BTN_GHOST}>{t('common.cancel')}</button>
            <button type="button" onClick={confirm} className="px-4 py-2 text-sm font-medium text-white rounded-lg shadow-sm bg-red-500 hover:bg-red-600">{t('autoReject.confirm')}</button>
          </>
        }
      >
        <p className="text-ink-muted mb-3">{t('autoReject.confirm.desc')}</p>
        {canMail && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={sendMail} onChange={(e) => setSendMail(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
            {t('autoReject.confirm.email')}
          </label>
        )}
      </Modal>
      {mailing && <EmailComposer open candidateId={app.candidateId} applicationId={app.id} templateId={TEMPLATE.rejection} onClose={() => setMailing(false)} />}
    </>
  );
}
