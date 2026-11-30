import { useStageName } from './jobStageContext';
import type { ColumnSla } from '../../domain/pipeline';
import type { Stage } from '../../domain/types';
import { useT } from '../../i18n/i18n';
import { STAGE_COLOR } from '../jobs/JobBits';

type Props = {
  stage: Stage;
  /** Visible (filtered) cards in the column. */
  count: number;
  /** Stage SLA and overdue cards, from every application in scope (a filter never changes them). */
  sla?: ColumnSla;
};

/**
 * Column title (board style): stage dot + name + soft count pill, then a small SLA line ("SLA 5d", plus a red
 * "2 late" chip when cards sit past it), with a thin muted stage-colour rule underneath.
 * End columns (no SLA) keep an empty line so every column's cards start at the same height.
 */
export function ColumnHeader({ stage, count, sla }: Props) {
  const t = useT();
  const label = useStageName();
  const color = STAGE_COLOR[stage];
  const name = label(stage);
  const overdue = sla?.overdue ?? 0;
  const days =
    sla?.slaMin === undefined
      ? undefined
      : sla.slaMin === sla.slaMax
        ? t('pipeline.col.slaDays', { days: sla.slaMin })
        : t('pipeline.col.slaRange', { min: sla.slaMin, max: sla.slaMax ?? sla.slaMin });
  return (
    <header data-testid="column-header" className="-mx-2 -mt-2 mb-2 px-3 pt-3 pb-2 border-b-2" style={{ borderBottomColor: `${color}80`, background: `${color}0f` }}>
      <div className="flex items-center gap-2 min-w-0 h-7">
        <span aria-hidden="true" className="shrink-0 size-2 rounded-full" style={{ background: color }} />
        <span className="min-w-0 text-[15px] font-bold text-slate-700 dark:text-white leading-tight truncate" title={name}>{name}</span>
        <span
          data-testid="column-count"
          className="shrink-0 min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-bold tabular-nums text-slate-600 dark:text-slate-200 flex items-center justify-center"
          style={{ background: `${color}1f` }}
        >
          {count}
        </span>
      </div>
      <div data-testid="column-sla" className="h-5 pl-4 flex items-center gap-1.5 text-[11px] font-semibold tabular-nums text-ink-muted dark:text-gray-400">
        {days && <span title={t('pipeline.col.slaTitle')}>{days}</span>}
        {overdue > 0 && (
          <span
            data-testid="column-overdue"
            title={t('pipeline.col.lateTitle', { n: overdue })}
            className="h-5 px-1.5 rounded-md flex items-center gap-0.5 bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400 font-bold"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[13px]">schedule</span>
            {t('pipeline.col.lateChip', { n: overdue })}
          </span>
        )}
      </div>
    </header>
  );
}
