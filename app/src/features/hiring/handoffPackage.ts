import { downloadCsv } from '../../components/download';
import { toCsv } from '../../domain/csv';
import { HANDOFF_TARGET } from '../../domain/hiring';
import type { Application, Candidate, Job, User } from '../../domain/types';
import { userName } from '../../domain/users';

/**
 * What the HRM receives on hand-off: the hire, the position and the accepted offer. The same payload goes to the
 * HRM API once it is live; until then the hand-off dialog lets HR download it as JSON and CSV.
 */
export type HandoffPackage = {
  target: string;
  applicationId: string;
  candidate: { id: string; fullName: string; email: string; phone: string };
  position: { jobId: string; title: string; department: string; location: string; level: string; hiringManager: string };
  offer: { salary: number; currency: string; startDate: string; contract: string } | null;
};

export function handoffPackage(app: Application, candidate: Candidate | undefined, job: Job, users: User[]): HandoffPackage {
  const offer = app.offer?.status === 'accepted' ? app.offer : undefined;
  return {
    target: HANDOFF_TARGET,
    applicationId: app.id,
    candidate: { id: app.candidateId, fullName: candidate?.name ?? '', email: candidate?.email ?? '', phone: candidate?.phone ?? '' },
    position: {
      jobId: job.id, title: job.title, department: job.department ?? '', location: job.location ?? '', level: job.level ?? '',
      hiringManager: userName(users, job.hiringManager),
    },
    offer: offer ? { salary: offer.salary, currency: offer.currency ?? 'VND', startDate: offer.startDate, contract: offer.contract } : null,
  };
}

/** One flat row with the same fields, for spreadsheets. */
export function handoffCsv(p: HandoffPackage): string {
  return toCsv([{
    applicationId: p.applicationId,
    candidateId: p.candidate.id, fullName: p.candidate.fullName, email: p.candidate.email, phone: p.candidate.phone,
    jobId: p.position.jobId, title: p.position.title, department: p.position.department, location: p.position.location,
    level: p.position.level, hiringManager: p.position.hiringManager,
    salary: p.offer?.salary ?? '', currency: p.offer?.currency ?? '', startDate: p.offer?.startDate ?? '', contract: p.offer?.contract ?? '',
  }]);
}

/** Saves `handoff-<application>.json` and `.csv`. No-op where blobs are unavailable (tests). */
export function downloadHandoffPackage(p: HandoffPackage): void {
  const name = `handoff-${p.applicationId}`;
  downloadCsv(`${name}.csv`, handoffCsv(p));
  if (typeof URL.createObjectURL !== 'function') return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }));
  a.download = `${name}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
}
