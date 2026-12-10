import { jobStageLabel, jobStages } from '../../domain/pipelineConfig';
import { STAGES, stageLabel } from '../../domain/stages';
import type { Job, Stage } from '../../domain/types';
import { useLang, useT } from '../../i18n/i18n';
import { isFixtureMode } from '../../data/fixtureMockup';

// App: AA text on each tint (700 shades) and no purple; pending approval reads as info blue.
const APP_STATUS_STYLE: Record<Job['status'], { pill: string; dot: string }> = {
  open: { pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', dot: 'bg-emerald-600 dark:bg-emerald-400' },
  draft: { pill: 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300', dot: 'bg-gray-400' },
  pending_approval: { pill: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300', dot: 'bg-blue-500 dark:bg-blue-400' },
  on_hold: { pill: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', dot: 'bg-amber-500 dark:bg-amber-400' },
  closed: { pill: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300', dot: 'bg-red-500 dark:bg-red-400' },
};

const MOCKUP_STATUS_STYLE: Record<Job['status'], { pill: string; dot: string }> = {
  open: { pill: 'bg-emerald-50 text-emerald-500', dot: 'bg-emerald-500' },
  draft: { pill: 'bg-gray-100 text-gray-500', dot: 'bg-gray-400' },
  pending_approval: { pill: 'bg-violet-50 text-violet-600', dot: 'bg-violet-500' },
  on_hold: { pill: 'bg-amber-50 text-amber-600', dot: 'bg-amber-500' },
  closed: { pill: 'bg-red-50 text-red-500', dot: 'bg-red-400' },
};

export function JobStatusBadge({ status }: { status: Job['status'] }) {
  const t = useT();
  const s = (isFixtureMode() ? MOCKUP_STATUS_STYLE : APP_STATUS_STYLE)[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-2xs font-bold ${s.pill}`}>
      <span className={`size-1.5 rounded-full ${s.dot}`}></span>
      {t(`jobs.status.${status}`)}
    </span>
  );
}

// App palette: brand-safe hues only (no purple / magenta / indigo). Orange is kept for Offer, the milestone stage.
// Hex (not CSS vars) because pipeline columns append an alpha suffix (`${color}0f`).
const APP_STAGE_COLOR: Record<Stage, string> = {
  new: '#8c8c8c',
  screening: '#4776a8',
  interview: '#2f8597',
  assessment: '#b7791f',
  final_interview: '#9c5b2e',
  custom_1: '#5b8fb9',
  custom_2: '#2e9c8a',
  custom_3: '#6f8f35',
  custom_4: '#c99a2e',
  custom_5: '#b5654a',
  custom_6: '#56708a',
  offer: '#ef5023',
  hired: '#16845d',
  rejected: '#d94343',
  withdrawn: '#737373',
};

const MOCKUP_STAGE_COLOR: Record<Stage, string> = {
  new: '#94a3b8',
  screening: '#3b82f6',
  interview: '#8b5cf6',
  assessment: '#a855f7',
  final_interview: '#d946ef',
  custom_1: '#0ea5e9',
  custom_2: '#14b8a6',
  custom_3: '#84cc16',
  custom_4: '#eab308',
  custom_5: '#ec4899',
  custom_6: '#6366f1',
  offer: '#F97316',
  hired: '#10b981',
  rejected: '#ef4444',
  withdrawn: '#64748b',
};

export const STAGE_COLOR: Record<Stage, string> = isFixtureMode() ? MOCKUP_STAGE_COLOR : APP_STAGE_COLOR;

/** Proportional segments per stage with a hover legend. */
/** `compact` fits the Jobs table at 1440px; elsewhere the bar keeps its full width. */
/** With `job`, the legend lists only that job's columns, in its order and with its own names (no unused custom slots). */
export function StageBar({ counts, compact, job }: { counts: Record<Stage, number>; compact?: boolean; job?: Pick<Job, 'pipeline' | 'stageNames'> }) {
  const t = useT();
  const [lang] = useLang();
  const total = STAGES.reduce((n, s) => n + counts[s], 0);
  const used = STAGES.filter((s) => counts[s] > 0).map((stage) => ({ stage }));
  const stages = job ? jobStages(job, used) : STAGES;
  const label = (s: Stage) => (job ? jobStageLabel(job, s, lang) : stageLabel(s, lang));
  return (
    <div className={`relative group/bar ${compact ? 'w-28' : 'w-40'}`} tabIndex={total ? 0 : undefined} aria-label={total ? stages.filter((s) => counts[s] > 0).map((s) => `${label(s)}: ${counts[s]}`).join(', ') : undefined}>
      <div className="flex h-2 rounded-full overflow-hidden bg-gray-100">
        {stages.filter((s) => counts[s] > 0).map((s) => (
          <div key={s} data-stage={s} style={{ width: `${(counts[s] / total) * 100}%`, background: STAGE_COLOR[s] }} />
        ))}
      </div>
      {/* Compact (Jobs list): the count only shows while the pointer is on this cell (not the row); it keeps its space so rows don't jump.
          Named groups (bar / cell) so hovering the row's `group` elsewhere never opens anything here. */}
      {/* App: the count always shows (a bare bar said nothing); the mockup fixture keeps it on hover only. */}
      <div className={`text-2xs font-bold mt-1 ${compact && isFixtureMode() ? 'text-muted opacity-0 transition-opacity group-hover/cell:opacity-100' : 'text-stone-600 dark:text-gray-300'}`}>
        {total === 1 ? t('jobs.bar.totalOne') : t('jobs.bar.total', { n: total })}
      </div>
      <div role="tooltip" className="hidden group-hover/bar:block group-focus-within/bar:block absolute left-0 top-full mt-1 z-20 bg-white border border-gray-100 shadow-lg rounded-xl p-3 w-52 space-y-1">
        {stages.map((s) => (
          <div key={s} className="flex items-center justify-between text-xs text-slate-600">
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ background: STAGE_COLOR[s] }}></span>
              <span className="truncate">{label(s)}</span>
            </span>
            <span className="font-bold">{counts[s]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
