import { mulberry32 } from '../../data/seed';
import { findDuplicateMatch } from '../../domain/dedupe';
import { hashString, parseCvFile, parseReport, type UploadLimits } from '../../domain/parseCv';
import type { Candidate } from '../../domain/types';
import type { QueueRow } from './useUploadQueue';

const KB = 1024;
const MB = 1024 * KB;

const cvName = (name: string, ext = 'pdf') => `${name.replace(/\s+/g, '_')}_CV.${ext}`;

/**
 * Sample rows loaded by the empty queue's "Show an example queue" link, so every state is visible without uploading: CVs added to the
 * pool, one merged, one possible duplicate waiting for HR (Merge / Skip work), one skipped and the per-file
 * failure reasons (type, size, parse). Both upload modes show this same list. They point at existing candidates and write nothing to the store until HR acts on the duplicate.
 */
export function showcaseRows(limits: UploadLimits, candidates: Candidate[]): QueueRow[] {
  if (candidates.length < 6) return [];
  const [dup, merged, ...rest] = candidates;
  const added = rest.slice(0, 3);
  const exts = ['pdf', 'docx', 'pdf'].filter((e) => limits.extensions.includes(e));
  const size = (i: number) => 180 * KB + ((i * 7919) % 900) * KB;

  const dupFile = { name: cvName(dup.name), size: 420 * KB };
  const parsed = parseCvFile(dupFile, mulberry32(hashString(dupFile.name)));
  const input = { ...parsed, parse: parseReport(dupFile.name, parsed, new Date().toISOString()) };

  const rows: Omit<QueueRow, 'id'>[] = [
    ...added.map((c, i) => ({
      name: cvName(c.name, exts[i % exts.length]), size: size(i), status: 'done' as const, progress: 100,
      outcome: 'created' as const, candidateId: c.id,
    })),
    { name: cvName(merged.name, 'docx'), size: size(5), status: 'done', progress: 100, outcome: 'merged', candidateId: merged.id },
    { ...dupFile, status: 'review', progress: 100, input, duplicateId: dup.id, duplicateName: dup.name, duplicateBy: findDuplicateMatch([dup], input)?.by },
    { name: 'Tran_Van_Binh_CV_cu.pdf', size: size(7), status: 'skipped', progress: 100, duplicateName: 'Tran Van Binh' },
    { name: 'Portfolio_thiet_ke.png', size: 2 * MB, status: 'failed', progress: 0, reason: 'type' },
    { name: 'Nguyen_Hoai_Nam_CV_scan.pdf', size: Math.round(8.4 * MB), status: 'failed', progress: 0, reason: 'size' },
    { name: 'Scan_CV_hong.pdf', size: 96 * KB, status: 'failed', progress: 0, reason: 'parse' },
    // No batch-limit sample: Ultra's 1000-file limit can't be hit by a demo row, and Standard and Bulk must open on
    // the same queue (same files, same counts). Dropping more than 10 files on Standard still shows that error.
  ];
  return rows.map((r, i) => ({ ...r, id: i + 1 }));
}
