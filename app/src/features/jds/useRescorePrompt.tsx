import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { toast } from '../../components/Toast';
import { BTN_GHOST, BTN_PRIMARY } from '../../components/ui';
import { inProcess } from '../../domain/jobClose';
import { useT } from '../../i18n/i18n';
import { me } from '../../store/session';
import { useStore } from '../../store/store';

/** In-process applications of the open jobs that use this JD (what "re-score" would touch). */
export function rescoreCount(jdId: string): number {
  const s = useStore.getState();
  const jobIds = new Set(s.jobs.filter((j) => j.jdId === jdId && j.status === 'open').map((j) => j.id));
  return inProcess(s.applications.filter((a) => jobIds.has(a.jobId))).length;
}

/**
 * After a JD edit that changed its scoring criteria while open jobs use it: "Re-score N applications?". Nothing is
 * re-scored on its own; cards keep "Scored on old JD" until HR re-scores. Re-scoring never runs the pipeline rules.
 */
export function useRescorePrompt() {
  const t = useT();
  const [ask, setAsk] = useState<{ jdId: string; n: number; then: () => void } | null>(null);

  /** Call right after saving; `changedBefore` is the JD's criteriaChangedAt before the save. Runs `then` when done. */
  const afterSave = (jdId: string, changedBefore: string | undefined, then: () => void) => {
    const after = useStore.getState().jds.find((j) => j.id === jdId)?.criteriaChangedAt;
    const n = after && after !== changedBefore ? rescoreCount(jdId) : 0;
    if (n > 0) setAsk({ jdId, n, then });
    else then();
  };

  const finish = (rescore: boolean) => {
    if (!ask) return;
    if (rescore) {
      const done = useStore.getState().rescoreJd(ask.jdId, me());
      toast(t('jds.rescore.done', { n: done }));
    }
    const then = ask.then;
    setAsk(null);
    then();
  };

  const dialog = (
    <Modal
      open={!!ask}
      title={t('jds.rescore.title')}
      onClose={() => finish(false)}
      footer={
        <>
          <button type="button" onClick={() => finish(false)} className={BTN_GHOST}>{t('jds.rescore.later')}</button>
          <button type="button" onClick={() => finish(true)} className={BTN_PRIMARY}>{t('jds.rescore.confirm', { n: ask?.n ?? 0 })}</button>
        </>
      }
    >
      <p className="text-sm text-ink-muted">{t('jds.rescore.body', { n: ask?.n ?? 0 })}</p>
    </Modal>
  );

  return { afterSave, dialog };
}
