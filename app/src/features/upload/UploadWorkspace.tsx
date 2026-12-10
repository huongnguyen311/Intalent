import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useCan } from '../../store/session';
import { AddToPipelineModal } from '../candidates/AddToPipelineModal';
import { Link } from 'react-router-dom';
import { Modal } from '../../components/Modal';
import { BTN_GHOST, BTN_PRIMARY } from '../../components/ui';
import { useT } from '../../i18n/i18n';
import { QueueRows, QueueStats, filterRows, QUEUE_FILTERS, type QueueFilter } from './QueueRows';
import { UploadModeSwitch } from './UploadModeSwitch';
import type { QueueRow, RunResult } from './useUploadQueue';

type Mode = 'normal' | 'ultra';

type Props = {
  mode: Mode;
  rows: QueueRow[];
  running: boolean;
  accept: string;
  maxFiles: number;
  /** Standard only: Bulk's file limit, for the hint that points HR to Bulk when they need more. */
  bulkMaxFiles?: number;
  /** Shown above the queue (Standard's "too many files" notice). */
  notice?: ReactNode;
  lastRun?: RunResult | null;
  /** The last run's profiles (created or merged), its pending duplicates and its UploadBatch id: "Add this run to a job". */
  lastRunCandidates?: string[];
  lastRunPending?: number;
  lastRunBatch?: string;
  dismissResult?: () => void;
  add: (files: File[]) => void;
  clear: () => void;
  start?: () => void;
  resolve: (id: number, choice: 'merge' | 'skip') => void;
  retry: (id: number) => void;
  /** Empty queue only: loads sample rows so HR can see every queue state before uploading. */
  onShowExample?: () => void;
};

const CARD = 'bg-white dark:bg-dark-surface rounded-xl border border-gray-200/70 dark:border-dark-raised shadow-soft';
const BTN = 'inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

/** True while files are dragged anywhere over the window, so the dropzone can light up before the cursor reaches it. */
function useWindowFileDrag(onDrop: (files: File[]) => void) {
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;

  useEffect(() => {
    const hasFiles = (e: globalThis.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const enter = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current++;
      setActive(true);
    };
    const leave = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setActive(false);
    };
    const over = (e: globalThis.DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    // A drop outside the dropzone still uploads instead of the browser opening the file.
    const drop = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setActive(false);
      dropRef.current(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return active;
}

/** Shared layout for Standard and Bulk (Ultra) upload: a tall dropzone with an entry spotlight, then the queue. */
export function UploadWorkspace({ mode, rows, running, accept, maxFiles, bulkMaxFiles, notice, lastRun, lastRunCandidates = [], lastRunPending = 0, lastRunBatch, dismissResult, add, clear, start, resolve, retry, onShowExample }: Props) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [spotlight, setSpotlight] = useState(true);
  const [filter, setFilter] = useState<QueueFilter>('all');
  /** Row whose Merge waits for HR's confirmation (merging cannot be undone). */
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const confirmRow = confirmId === null ? undefined : rows.find((r) => r.id === confirmId && r.status === 'review');
  const onResolve = (id: number, choice: 'merge' | 'skip') => (choice === 'merge' ? setConfirmId(id) : resolve(id, choice));
  const confirmMerge = () => {
    if (confirmRow) resolve(confirmRow.id, 'merge');
    setConfirmId(null);
  };
  const shownRows = filterRows(rows, filter);
  const windowDrag = useWindowFileDrag(add);
  const ultra = mode === 'ultra';
  const queued = rows.filter((r) => r.status === 'queued').length;
  const settled = rows.filter((r) => r.status !== 'queued' && r.status !== 'parsing').length;
  const dragging = over || windowDrag;
  // Any drag means the user found the dropzone: the entry glow gives way to the drag state.
  const glow = spotlight && !dragging;

  const open = () => {
    setSpotlight(false);
    inputRef.current?.click();
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    // Handled here; keep the window listener from adding the same files again.
    e.stopPropagation();
    setOver(false);
    add(Array.from(e.dataTransfer.files));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  };

  const steps = ultra
    ? [
        { icon: 'upload_file', label: t('ultra.step.drop') },
        { icon: 'rocket_launch', label: t('ultra.step.start') },
        { icon: 'fact_check', label: t('ultra.step.parse') },
      ]
    : [
        { icon: 'upload_file', label: t('upload.step.drop') },
        { icon: 'auto_awesome', label: t('upload.step.parse') },
        { icon: 'fact_check', label: t('upload.step.review') },
      ];

  return (
    <div className="p-8 max-w-[1400px] mx-auto min-h-full">
      <div className="flex flex-col gap-4">
        <UploadModeSwitch mode={mode} />

        {/* Dropzone */}
        <div className={`${CARD} relative p-2`}>
          <div
            role="button"
            tabIndex={0}
            aria-label={t(ultra ? 'ultra.drop.title' : 'upload.drop.title')}
            onClick={open}
            onKeyDown={onKey}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
            // The entry glow ends with its border animation (no timer to clean up).
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) setSpotlight(false);
            }}
            className={`group relative min-h-[176px] flex flex-col items-center justify-center text-center gap-2.5 rounded-lg border-2 border-dashed px-6 py-6 cursor-pointer transition-colors duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
              dragging
                ? 'border-primary bg-primary/[0.05]'
                : `border-gray-200 dark:border-dark-line hover:border-primary/50 hover:bg-orange-50/40 dark:hover:bg-primary/5 ${glow ? 'upload-glow' : ''}`
            }`}
          >
            <div
              className={`size-11 rounded-xl flex items-center justify-center transition-transform duration-200 ${dragging ? 'scale-110' : ''} ${
                ultra ? 'bg-ink dark:bg-white/10 text-white' : 'bg-primary/10 text-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[24px] icon-filled">{dragging ? 'download' : ultra ? 'bolt' : 'cloud_upload'}</span>
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink dark:text-white">
                {dragging ? t('upload.drop.release') : ultra ? t('upload.bulk.title', { max: maxFiles }) : t('upload.drop.title')}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5 max-w-md">{t(ultra ? 'ultra.drop.hint' : 'upload.drop.hint')}</p>
            </div>
            <div className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 transition-opacity ${dragging ? 'opacity-0' : ''}`}>
              <span className={`${BTN} ${ultra ? 'border border-gray-200 dark:border-dark-line bg-white dark:bg-transparent text-ink dark:text-white group-hover:border-primary/60' : 'bg-primary hover:bg-primary-hover text-white shadow-sm'}`}>
                <span className="material-symbols-outlined text-[16px]">folder_open</span>
                {t('upload.browse')}
              </span>
              <span className="text-2xs text-muted dark:text-gray-400">{t(ultra ? 'upload.bulk.limits' : 'upload.drop.limits', { max: maxFiles })}</span>
            </div>
            <input
              ref={inputRef}
              multiple
              accept={accept}
              className="sr-only"
              type="file"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                add(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
          </div>

          {/* How it works + Ultra's start button */}
          <div className="flex flex-col md:flex-row md:items-center gap-3 px-2 pt-2.5 pb-0.5">
            <ol className="flex flex-1 flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-ink-muted">
              {steps.map((s, i) => (
                <li key={s.icon} className="flex items-center gap-2">
                  <span className="flex items-center gap-1.5">
                    <span className="size-5 rounded-full bg-primary/10 text-primary text-2xs font-bold flex items-center justify-center tabular-nums">{i + 1}</span>
                    <span className="material-symbols-outlined text-[16px] text-gray-400">{s.icon}</span>
                    {s.label}
                  </span>
                  {i < steps.length - 1 && <span className="material-symbols-outlined text-[14px] text-gray-300 dark:text-gray-600">chevron_right</span>}
                </li>
              ))}
            </ol>
            {!ultra && bulkMaxFiles && (
              <p className="text-xs text-muted dark:text-gray-400 md:text-right">
                {t('upload.bulkHint.text', { max: maxFiles })}{' '}
                <Link to="/upload-ultra" className="font-semibold text-primary hover:underline">
                  {t('upload.bulkHint.link', { max: bulkMaxFiles })}
                </Link>
              </p>
            )}
            {ultra && start && (
              <button onClick={start} disabled={!queued || running} className={`${BTN} bg-primary hover:bg-primary-hover text-white`}>
                <span className="material-symbols-outlined text-[16px]">rocket_launch</span>
                {t('ultra.process')}
                {queued > 0 && <span className="ml-1 rounded-full bg-white/20 px-1.5 text-2xs tabular-nums">{queued}</span>}
              </button>
            )}
          </div>
        </div>

        {notice}

        {/* Completion banner */}
        {lastRun && !running && <ResultBanner result={lastRun} onDismiss={dismissResult} candidateIds={lastRunCandidates} pending={lastRunPending} batchId={lastRunBatch} />}

        {/* Queue */}
        <section className={`${CARD} overflow-hidden`}>
          <header className={`flex items-center gap-2 px-4 ${rows.length ? 'h-10 pt-1' : 'h-12'} ${rows.length ? '' : 'border-b border-gray-100 dark:border-dark-raised'}`}>
            <h3 className="text-sm font-bold whitespace-nowrap text-ink dark:text-white">{t(ultra ? 'ultra.status.title' : 'upload.queue.title')}</h3>
            {rows.length > 0 && <span className="hidden sm:inline text-xs text-muted dark:text-gray-400 tabular-nums whitespace-nowrap">· {t('upload.stat.files', { n: rows.length })}</span>}
            {running && (
              <span className="inline-flex items-center gap-1.5 ml-2 text-xs font-semibold text-primary whitespace-nowrap" aria-live="polite">
                <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>
                {t('upload.progress', { done: settled, total: rows.length })}
              </span>
            )}
            {rows.length > 0 && (ultra || !running) && (
              <button onClick={clear} className="ml-auto whitespace-nowrap text-xs font-semibold text-ink-muted hover:text-primary">
                {t(ultra ? 'ultra.clear' : 'upload.queue.clearFinished')}
              </button>
            )}
          </header>
          <QueueStats rows={rows} />
          {rows.length > 0 && <QueueFilterBar rows={rows} value={filter} onChange={setFilter} />}
          {rows.length === 0 ? (
            <div className="flex flex-col items-center text-center py-12 px-6">
              <div className="size-10 rounded-full bg-gray-100 dark:bg-white/5 flex items-center justify-center text-muted dark:text-gray-400 mb-3">
                <span className="material-symbols-outlined text-[24px]">draft</span>
              </div>
              <p className="text-sm font-semibold text-ink dark:text-white">{t(ultra ? 'ultra.empty.title' : 'upload.empty.title')}</p>
              <p className="text-xs text-ink-muted mt-1">{t(ultra ? 'ultra.empty.hint' : 'upload.empty.hint')}</p>
              {onShowExample && (
                <button type="button" onClick={onShowExample} className="mt-3 text-xs font-semibold text-primary hover:underline">
                  {t('upload.example.show')}
                </button>
              )}
            </div>
          ) : (
            shownRows.length ? (
              <QueueRows rows={shownRows} compact maxFiles={maxFiles} onResolve={onResolve} onRetry={retry} />
            ) : (
              <p className="px-4 py-8 text-center text-xs text-ink-muted">{t('upload.filter.empty')}</p>
            )
          )}
        </section>
      </div>
      {confirmRow && <MergeConfirm row={confirmRow} onCancel={() => setConfirmId(null)} onConfirm={confirmMerge} />}
    </div>
  );
}

/**
 * Merge is irreversible, so it asks first and says what it does (see `upsertCandidate`): the existing profile keeps
 * its identity and history, blank fields are filled from the new CV, list fields are combined, and the file is
 * added as the profile's latest CV version.
 */
function MergeConfirm({ row, onCancel, onConfirm }: { row: QueueRow; onCancel: () => void; onConfirm: () => void }) {
  const t = useT();
  const name = row.duplicateName ?? '';
  return (
    <Modal
      open
      title={t('upload.mergeConfirm.title')}
      onClose={onCancel}
      focusField={false}
      footer={
        <>
          <button type="button" onClick={onCancel} className={BTN_GHOST}>{t('common.cancel')}</button>
          <button type="button" onClick={onConfirm} className={BTN_PRIMARY}>{t('upload.action.merge')}</button>
        </>
      }
    >
      <p>
        {t('upload.mergeConfirm.body', { file: row.name, name })}
        {row.duplicateBy && <> {t(row.duplicateBy === 'email' ? 'upload.mergeConfirm.byEmail' : 'upload.mergeConfirm.byPhone')}</>}
      </p>
      <ul className="mt-3 list-disc pl-5 space-y-1 text-ink-muted">
        <li>{t('upload.mergeConfirm.keep', { name })}</li>
        <li>{t('upload.mergeConfirm.fill')}</li>
        <li>{t('upload.mergeConfirm.version')}</li>
      </ul>
      <p className="mt-3 text-xs font-semibold text-ink dark:text-white">{t('upload.mergeConfirm.undo')}</p>
      {row.duplicateId && (
        <Link to={`/candidates/${row.duplicateId}`} target="_blank" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
          {t('upload.mergeConfirm.viewProfile', { name })}
          <span aria-hidden="true" className="material-symbols-outlined text-[14px]">open_in_new</span>
        </Link>
      )}
    </Modal>
  );
}

/** Shown once a run finishes: what happened, and the next step (open the pool, or resolve rows below). */
function ResultBanner({ result, onDismiss, candidateIds = [], pending = 0, batchId }: {
  result: RunResult; onDismiss?: () => void; candidateIds?: string[]; pending?: number; batchId?: string;
}) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const canAdd = useCan()('pipeline.move') && candidateIds.length > 0;
  const { total, created, merged, review, skipped, failed } = result;
  const clean = review === 0 && failed === 0;
  const tone = clean
    ? 'border-green-200 bg-green-50 dark:border-green-500/20 dark:bg-green-500/10'
    : 'border-amber-200 bg-amber-50 dark:border-amber-500/20 dark:bg-amber-500/10';
  return (
    <div role="status" className={`upload-row-in flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border px-4 py-3 ${tone}`}>
      <span className={`size-9 shrink-0 rounded-full flex items-center justify-center ${clean ? 'bg-green-500 text-white' : 'bg-amber-500 text-white'}`}>
        <span className="material-symbols-outlined text-[20px] icon-filled">{clean ? 'task_alt' : 'priority_high'}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-ink dark:text-white">
          {t('upload.result.title')}
          <span className="font-normal text-ink-muted"> · {t(clean ? 'upload.result.allGood' : 'upload.result.needsReview')}</span>
        </p>
        <p className="text-xs text-ink-muted mt-0.5 tabular-nums">{t('upload.result.body', { total, created, merged, review, skipped, failed })}</p>
        {canAdd && pending > 0 && <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">{t('upload.result.pendingNotAdded', { n: pending })}</p>}
      </div>
      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        {canAdd && (
          <button type="button" data-testid="upload-add-to-job" onClick={() => setAdding(true)} className={`${BTN} h-8 bg-primary text-white hover:bg-primary-hover`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">playlist_add</span>
            {t('upload.result.addToJob', { n: candidateIds.length })}
          </button>
        )}
        {created + merged > 0 && (
          <Link to={batchId ? `/candidates?batch=${encodeURIComponent(batchId)}` : '/candidates'} className={`${BTN} h-8 bg-ink dark:bg-white text-white dark:text-gray-900 hover:opacity-90`}>
            <span className="material-symbols-outlined text-[16px]">groups</span>
            {t('upload.result.openPool')}
          </Link>
        )}
        {adding && <AddToPipelineModal open candidateIds={candidateIds} onClose={() => setAdding(false)} />}
        {onDismiss && (
          <button onClick={onDismiss} aria-label={t('upload.result.dismiss')} className="size-8 rounded-lg flex items-center justify-center text-ink-muted hover:bg-black/5 dark:hover:bg-white/10">
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** All / Possible duplicates / Errors / Added: lets HR find the few rows that need a decision in a long queue. */
function QueueFilterBar({ rows, value, onChange }: { rows: QueueRow[]; value: QueueFilter; onChange: (f: QueueFilter) => void }) {
  const t = useT();
  return (
    <div role="group" aria-label={t('upload.filter.label')} className="flex flex-wrap items-center gap-1 px-4 py-2 border-b border-gray-100 dark:border-dark-raised">
      {QUEUE_FILTERS.map((f) => {
        const n = filterRows(rows, f).length;
        const on = f === value;
        return (
          <button
            key={f}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(f)}
            className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold transition-colors ${
              on ? 'bg-primary/10 text-primary' : 'text-ink-muted hover:text-ink dark:hover:text-white hover:bg-gray-50 dark:hover:bg-white/5'
            }`}
          >
            {t(`upload.filter.${f}`)}
            <span className="tabular-nums opacity-70">{n}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Standard got more files than one batch takes: offer Bulk (carrying every file over) or the first `max` only. */
export function OverflowNotice({ count, max, onBulk, onStandard, onCancel }: { count: number; max: number; onBulk: () => void; onStandard: () => void; onCancel: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="upload-row-in flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border px-4 py-3 border-amber-200 bg-amber-50 dark:border-amber-500/20 dark:bg-amber-500/10">
      <span className="size-9 shrink-0 rounded-full flex items-center justify-center bg-amber-500 text-white">
        <span className="material-symbols-outlined text-[20px] icon-filled">library_add</span>
      </span>
      <p className="min-w-0 flex-1 text-sm text-ink dark:text-white">{t('upload.overflow.body', { n: count, max })}</p>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button onClick={onBulk} className={`${BTN} bg-primary hover:bg-primary-hover text-white`}>
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">bolt</span>
          {t('upload.overflow.toBulk')}
        </button>
        <button onClick={onStandard} className={`${BTN} border border-gray-200 dark:border-dark-line bg-white dark:bg-transparent text-ink dark:text-white hover:border-primary/60`}>
          {t('upload.overflow.firstOnly', { max })}
        </button>
        <button onClick={onCancel} className={`${BTN} px-3 text-ink-muted hover:text-ink dark:hover:text-white`}>
          {t('upload.overflow.cancel')}
        </button>
      </div>
    </div>
  );
}
