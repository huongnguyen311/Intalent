import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '../../components/Toast';
import { mulberry32 } from '../../data/seed';
import { findDuplicateMatch, type DuplicateBasis } from '../../domain/dedupe';
import { checkCvReadable, hashString, parseCvFile, parseReport, validateFiles, type RejectReason, type UploadLimits } from '../../domain/parseCv';
import type { CandidateInput } from '../../domain/types';
import { useT } from '../../i18n/i18n';
import { me } from '../../store/session';
import { useStore } from '../../store/store';

/** `review`: the parsed CV matches an existing profile (email/phone) and waits for HR to merge or skip it. */
export type RowStatus = 'queued' | 'parsing' | 'done' | 'failed' | 'review' | 'skipped';

export interface QueueRow {
  id: number;
  name: string;
  size: number;
  status: RowStatus;
  /** 0-100 while parsing. */
  progress: number;
  outcome?: 'created' | 'merged';
  candidateId?: string;
  /** `interrupted`: the page was left while the file waited or parsed; the file itself is gone, so it must be uploaded again. */
  reason?: RejectReason | 'parse' | 'interrupted';
  /** `review` rows: the parsed data and the profile it may duplicate. */
  input?: CandidateInput;
  duplicateId?: string;
  duplicateName?: string;
  /** `review` rows: what matched the existing profile (email or phone). */
  duplicateBy?: DuplicateBasis;
  /** The upload run (UploadBatch id) the file came in with. */
  batchId?: string;
}

/**
 * Counts for the last batch: every file added since the previous run finished, including files rejected before
 * the run (type, size, batch limit). The parts always add up to `total` and follow Merge / Skip live.
 */
export interface RunResult {
  total: number;
  created: number;
  merged: number;
  review: number;
  skipped: number;
  failed: number;
}

/** Tally of one batch's rows; queued/parsing rows count toward `total` only (none are left once a run finished). */
export function batchResult(rows: QueueRow[]): RunResult {
  const r: RunResult = { total: rows.length, created: 0, merged: 0, review: 0, skipped: 0, failed: 0 };
  for (const row of rows) {
    if (row.status === 'done') r[row.outcome === 'merged' ? 'merged' : 'created']++;
    else if (row.status === 'review' || row.status === 'skipped' || row.status === 'failed') r[row.status]++;
  }
  return r;
}

const TICK_MS = 120;
const STEP = 25;

interface Options {
  limits: UploadLimits;
  /** Candidate source recorded on created/merged profiles. */
  source: string;
  /** Rows parsed in parallel. */
  concurrency: number;
  /** Start parsing as soon as files are added; otherwise wait for `start()`. */
  autoStart: boolean;
  /** Rows already in the queue when the page opens. Real sessions open empty; see `showExample` for the sample. */
  initialRows?: () => QueueRow[];
  /**
   * Keeps the latest queue report in sessionStorage under this name (per signed-in user), so leaving the page and
   * coming back (e.g. to check a profile) restores the rows, the banner and pending Merge / Skip decisions.
   */
  persistKey?: string;
}

/** Row metadata kept across page visits: no File objects and no parsed CV data (it is re-derived on Merge). */
type StoredRow = Pick<QueueRow, 'id' | 'name' | 'size' | 'status' | 'outcome' | 'candidateId' | 'reason' | 'duplicateId' | 'duplicateName' | 'duplicateBy' | 'batchId'>;
interface StoredQueue {
  v: 1;
  rows: StoredRow[];
  batch: number[];
  batchClosed: boolean;
  finished: boolean;
}

const storageKey = (key: string) => `intalent.upload.${key}.${me()}`;

function readStored(key: string): StoredQueue | null {
  try {
    const raw = sessionStorage.getItem(storageKey(key));
    const data = raw ? (JSON.parse(raw) as StoredQueue) : null;
    return data?.v === 1 && Array.isArray(data.rows) ? data : null;
  } catch {
    return null;
  }
}

function writeStored(key: string, data: StoredQueue | null) {
  try {
    if (data && data.rows.length) sessionStorage.setItem(storageKey(key), JSON.stringify(data));
    else sessionStorage.removeItem(storageKey(key));
  } catch {
    // Storage full or blocked: the report simply won't survive navigation.
  }
}

const toStored = (r: QueueRow): StoredRow => ({
  id: r.id, name: r.name, size: r.size, status: r.status, outcome: r.outcome, candidateId: r.candidateId,
  reason: r.reason, duplicateId: r.duplicateId, duplicateName: r.duplicateName, duplicateBy: r.duplicateBy, batchId: r.batchId,
});

/**
 * Restores a stored queue. Rows that were still waiting or parsing when HR left cannot resume (their files are gone),
 * so they end as "interrupted, upload again" and the batch counts as finished.
 */
function restore(data: StoredQueue) {
  let interrupted = false;
  const rows: QueueRow[] = data.rows.map((r) => {
    if (r.status === 'queued' || r.status === 'parsing') {
      interrupted = true;
      return { ...r, status: 'failed', reason: 'interrupted', progress: 0 };
    }
    return { ...r, progress: r.status === 'failed' ? 0 : 100 };
  });
  const batch = new Set(data.batch.filter((id) => rows.some((r) => r.id === id)));
  return {
    rows,
    batch,
    batchClosed: interrupted || data.batchClosed,
    finished: batch.size > 0 && (interrupted || data.finished),
  };
}

/** The parsed CV for a file (deterministic per file name, so a restored duplicate row can still be merged). */
function parseQueued(file: { name: string; size: number }): CandidateInput {
  const parsed = parseCvFile(file, mulberry32(hashString(file.name)));
  // Some CVs carry no English level: leave it empty rather than guess (PRD AC-07).
  const raw = hashString(file.name) % 5 === 0 ? { ...parsed, english: '' } : parsed;
  return { ...raw, parse: parseReport(file.name, raw, new Date().toISOString()) };
}

/** Simulated CV parsing queue: queued, parsing (timer-driven progress), done (created or merged) or failed. */
export function useUploadQueue({ limits, source, concurrency, autoStart, initialRows, persistKey }: Options) {
  const t = useT();
  const [restored] = useState(() => {
    const stored = persistKey ? readStored(persistKey) : null;
    return stored ? restore(stored) : null;
  });
  const [initial] = useState(() => restored?.rows ?? initialRows?.() ?? []);
  const rowsRef = useRef<QueueRow[]>(initial);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Ids of the rows in the current batch; a new batch starts with the first add after a run finished. */
  const batchRef = useRef<Set<number>>(restored?.batch ?? new Set());
  const batchClosed = useRef(restored?.batchClosed ?? true);
  /** UploadBatch id of the current run. */
  const batchIdRef = useRef<string>(restored?.rows.find((r) => restored.batch.has(r.id))?.batchId ?? '');
  /** Content sanity check per row id (see `checkCvReadable`): pending until the file's first bytes are read. */
  const checksRef = useRef<Map<number, boolean | 'pending'>>(new Map());
  const nextId = useRef(initial.reduce((m, r) => Math.max(m, r.id), 0) + 1);
  const [rows, setRows] = useState<QueueRow[]>(initial);
  const [running, setRunning] = useState(false);
  /** True once a run finished, until the banner is dismissed or a new batch starts. */
  const [finished, setFinished] = useState(restored?.finished ?? false);
  const finishedRef = useRef(finished);
  finishedRef.current = finished;
  /** Result of the last finished batch, for the completion banner; recomputed from the rows so Merge / Skip update it. */
  const lastRun = useMemo<RunResult | null>(
    () => (finished ? batchResult(rows.filter((r) => batchRef.current.has(r.id))) : null),
    [finished, rows],
  );

  const publish = () => setRows([...rowsRef.current]);

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setRunning(false);
  };

  /** Saves the profile (merging only when HR confirmed) and, with a job chosen, adds it to that pipeline. */
  const commit = (r: QueueRow, input: CandidateInput) => {
    const st = useStore.getState();
    const { candidate, created } = st.upsertCandidate(input, { source, by: me() });
    // New and merged profiles both belong to the run, so "add this run to a job" and the Upload-run filter find them.
    if (r.batchId) {
      const files = rowsRef.current.filter((x) => x.batchId === r.batchId).length;
      st.tagUploadBatch({ id: r.batchId, by: me(), at: new Date().toISOString(), files }, candidate.id);
    }
    r.status = 'done';
    r.outcome = created ? 'created' : 'merged';
    r.candidateId = candidate.id;
    r.input = undefined;
  };

  const tick = () => {
    const all = rowsRef.current;
    let active = all.filter((r) => r.status === 'parsing').length;
    for (const r of all) {
      if (active >= concurrency) break;
      if (r.status === 'queued') {
        r.status = 'parsing';
        r.progress = 0;
        active++;
      }
    }
    for (const r of all) {
      if (r.status !== 'parsing') continue;
      r.progress = Math.min(100, r.progress + STEP);
      if (r.progress < 100) continue;
      // Hold at 100% until the content check is back; an unreadable file (not a real PDF/DOCX, empty TXT) fails.
      const check = checksRef.current.get(r.id);
      if (check === 'pending') continue;
      checksRef.current.delete(r.id);
      if (check === false) {
        r.status = 'failed';
        r.reason = 'parse';
        useStore.getState().logParseFailure(r.name, me());
        continue;
      }
      try {
        const input = parseQueued(r);
        // Never merge on our own (PRD AC-11): a match by email/phone waits for HR to confirm.
        const dup = findDuplicateMatch(useStore.getState().candidates, input);
        if (dup) {
          r.status = 'review';
          r.input = input;
          r.duplicateId = dup.candidate.id;
          r.duplicateName = dup.candidate.name;
          r.duplicateBy = dup.by;
          continue;
        }
        commit(r, input);
      } catch {
        r.status = 'failed';
        r.reason = 'parse';
        useStore.getState().logParseFailure(r.name, me());
      }
    }
    publish();
    if (!all.some((r) => r.status === 'queued' || r.status === 'parsing')) {
      stopTimer();
      const { created, merged, review } = batchResult(all.filter((r) => batchRef.current.has(r.id)));
      batchClosed.current = true;
      setFinished(true);
      if (created + merged > 0) toast(t('upload.toast.done', { created, merged }), 'success');
      if (review > 0) toast(t('upload.toast.review', { n: review }), 'info');
    }
  };

  const ensureTimer = () => {
    if (timerRef.current) return;
    timerRef.current = setInterval(tick, TICK_MS);
    setRunning(true);
  };

  const add = (files: { name: string; size: number }[]) => {
    const { accepted, rejected } = validateFiles(files, limits);
    /** Starts the content check for a file that may be parsed (now, or after a batch-limit retry). */
    const check = (id: number, file: { name: string; size: number }) => {
      const checks = checksRef.current;
      checks.set(id, 'pending');
      void checkCvReadable(file).then((ok) => {
        if (checksRef.current === checks && checks.get(id) === 'pending') checks.set(id, ok);
      });
    };
    const fresh: QueueRow[] = [
      ...rejected.map(({ file, reason }) => {
        const id = nextId.current++;
        if (reason === 'batch') check(id, file);
        return { id, name: file.name, size: file.size, status: 'failed' as const, progress: 0, reason };
      }),
      ...accepted.map((file) => {
        const id = nextId.current++;
        check(id, file);
        return { id, name: file.name, size: file.size, status: 'queued' as const, progress: 0 };
      }),
    ];
    if (!fresh.length) return;
    // The first files after a finished run open a new batch; files added before the run starts join the current one.
    if (batchClosed.current) {
      batchRef.current = new Set();
      batchIdRef.current = `ub-${Date.now().toString(36)}-${nextId.current}`;
      batchClosed.current = false;
      setFinished(false);
    }
    fresh.forEach((r) => {
      batchRef.current.add(r.id);
      r.batchId = batchIdRef.current;
    });
    // Newest batch on top, where the user is looking right after the drop.
    rowsRef.current = [...fresh, ...rowsRef.current];
    publish();
    if (rejected.length) toast(t('upload.toast.rejected', { n: rejected.length }), 'error');
    if (accepted.length) {
      toast(t(autoStart ? 'upload.toast.added' : 'upload.toast.addedManual', { n: accepted.length }), 'info');
    }
    if (autoStart && accepted.length) ensureTimer();
  };

  const start = () => {
    setFinished(false);
    ensureTimer();
  };

  /** HR's answer for a `review` row: merge into the matching profile, or leave it untouched. */
  const resolve = (id: number, choice: 'merge' | 'skip') => {
    const r = rowsRef.current.find((x) => x.id === id);
    if (!r || r.status !== 'review') return;
    const name = r.duplicateName ?? '';
    if (choice === 'merge') {
      // A row restored after leaving the page keeps no parsed data; the same file name parses to the same CV.
      commit(r, r.input ?? parseQueued(r));
      toast(t('upload.toast.merged', { name }), 'success');
    } else {
      r.status = 'skipped';
      r.input = undefined;
      toast(t('upload.toast.skipped', { file: r.name }), 'info');
    }
    publish();
  };

  /** Re-queues a file that only missed the batch limit (type and size errors would fail again). */
  const retry = (id: number) => {
    const r = rowsRef.current.find((x) => x.id === id);
    if (!r || r.status !== 'failed' || r.reason !== 'batch') return;
    r.status = 'queued';
    r.reason = undefined;
    r.progress = 0;
    if (batchClosed.current) {
      batchRef.current = new Set();
      batchIdRef.current = `ub-${Date.now().toString(36)}-${r.id}`;
      batchClosed.current = false;
      setFinished(false);
    }
    batchRef.current.add(r.id);
    r.batchId = batchIdRef.current;
    publish();
    if (autoStart) ensureTimer();
  };

  const clear = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    rowsRef.current = [];
    checksRef.current = new Map();
    batchRef.current = new Set();
    batchClosed.current = true;
    setRunning(false);
    setFinished(false);
    setRows([]);
  }, []);

  /** Writes the current report to sessionStorage (no-op without `persistKey`). */
  const save = () => {
    if (!persistKey) return;
    writeStored(persistKey, {
      v: 1,
      rows: rowsRef.current.map(toStored),
      batch: [...batchRef.current],
      batchClosed: batchClosed.current,
      finished: finishedRef.current,
    });
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  // Settled states are saved as they change; while parsing, the save on leaving the page covers in-flight rows.
  useEffect(() => {
    if (!running) saveRef.current();
  }, [rows, finished, running]);

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
      saveRef.current();
    },
    [],
  );

  const dismissResult = useCallback(() => setFinished(false), []);

  /**
   * Fills an empty queue with sample rows (every queue state) when HR asks to see an example. They are not a batch:
   * no completion banner, and nothing is written to the store until HR acts on the duplicate row.
   */
  const showExample = useCallback((sample: QueueRow[]) => {
    if (rowsRef.current.length || !sample.length) return;
    const base = nextId.current;
    rowsRef.current = sample.map((r, i) => ({ ...r, id: base + i }));
    nextId.current = base + sample.length;
    setRows([...rowsRef.current]);
  }, []);

  /** Profiles the last finished run created or merged (what "Add this run to a job" adds). */
  const lastRunCandidates = useMemo(
    () => (finished ? [...new Set(rows.filter((r) => batchRef.current.has(r.id) && r.status === 'done' && r.candidateId).map((r) => r.candidateId!))] : []),
    [finished, rows],
  );
  /** Files of the last run held back from that: duplicates HR has not settled yet. */
  const lastRunPending = useMemo(() => (finished ? rows.filter((r) => batchRef.current.has(r.id) && r.status === 'review').length : 0), [finished, rows]);

  const lastRunBatch = finished ? batchIdRef.current || undefined : undefined;

  return { rows, running, lastRun, lastRunCandidates, lastRunPending, lastRunBatch, dismissResult, add, start, clear, resolve, retry, showExample };
}
