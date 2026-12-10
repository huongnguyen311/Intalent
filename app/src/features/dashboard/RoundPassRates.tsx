import { useMemo, useState } from 'react';
import { jobStageLabel } from '../../domain/pipelineConfig';
import { passRateReport } from '../../domain/rounds';
import type { Application, Job, Stage } from '../../domain/types';
import { useLang, useT } from '../../i18n/i18n';
import { CAPTION, Panel, TRACK } from './DashboardWidgets';

const SELECT = 'h-9 rounded-lg border border-hairline bg-white dark:bg-dark-surface dark:border-white/10 pl-3 pr-9 text-xs font-semibold text-slate-700 dark:text-gray-200';

/**
 * "Tỷ lệ qua vòng": per round, how many applications reached it and the share that went on to the next one, plus the
 * Đạt / Không đạt results HR recorded. One job shows its own columns and names; "All jobs" the standard stages.
 * Same cohort and filters as the funnel (period, recruiter, the viewer's jobs).
 */
export function RoundPassRates({ applications, jobs, from, until }: { applications: Application[]; jobs: Job[]; from?: number; until?: number }) {
  const t = useT();
  const [lang] = useLang();
  const [jobId, setJobId] = useState('');
  const job = jobs.find((j) => j.id === jobId);
  const rows = useMemo(() => passRateReport(applications, jobs, job?.id, from, until), [applications, jobs, job, from, until]);
  const top = rows[0]?.reached ?? 0;
  const label = (s: Stage) => jobStageLabel(job, s, lang);
  return (
    <Panel
      title={t('dashboard.passRates')}
      caption={t('dashboard.passRatesHint')}
      testId="dashboard-pass-rates"
      action={
        <select aria-label={t('dashboard.passRates.job')} className={SELECT} value={jobId} onChange={(e) => setJobId(e.target.value)}>
          <option value="">{t('dashboard.passRates.allJobs')}</option>
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
        </select>
      }
    >
      {top === 0 ? (
        <p className={CAPTION}>{t('dashboard.noApplications')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2 pr-4 font-semibold">{t('dashboard.passRates.stage')}</th>
                <th className="py-2 pr-4 font-semibold text-right">{t('dashboard.passRates.reached')}</th>
                <th className="py-2 pr-4 font-semibold w-[40%]">{t('dashboard.passRates.rate')}</th>
                <th className="py-2 font-semibold text-right">{t('dashboard.passRates.results')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline dark:divide-white/10">
              {rows.map((r) => (
                <tr key={r.stage} data-testid={`pass-rate-${r.stage}`}>
                  <td className="py-2 pr-4 font-semibold text-slate-800 dark:text-gray-100">{label(r.stage)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{r.reached}</td>
                  <td className="py-2 pr-4">
                    {r.rate === undefined ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className={`flex-1 ${TRACK}`}><div className="h-2 rounded bg-primary" style={{ width: `${r.rate}%` }} /></div>
                        <span className="w-10 text-right font-bold tabular-nums">{r.rate}%</span>
                      </div>
                    )}
                  </td>
                  <td className="py-2 text-right text-xs tabular-nums">
                    {r.pass + r.fail > 0 ? (
                      <span title={t('dashboard.passRates.resultsHint')}>
                        {/* A zero count stays neutral grey: red or green only when there is something to see. */}
                        <span className={r.pass ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-stone-500 dark:text-gray-400'}>{r.pass} {t('round.result.pass')}</span>
                        {' · '}
                        <span className={r.fail ? 'font-semibold text-red-700 dark:text-red-300' : 'text-stone-500 dark:text-gray-400'}>{r.fail} {t('round.result.fail')}</span>
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
