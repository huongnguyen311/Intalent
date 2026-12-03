import { useMemo } from 'react';
import { INTERVIEW_TEMPLATES, stageEmail, templateName } from '../../domain/hiring';
import type { Job, Stage, StageEmail } from '../../domain/types';
import { useLang, useT } from '../../i18n/i18n';
import { useStore } from '../../store/store';
import { STAGE_COLOR } from '../jobs/JobBits';

/** Editable per-stage email settings: every column has an entry; template '' = no email. */
export type StageEmailDraft = Partial<Record<Stage, StageEmail>>;

const FIELD =
  'h-9 py-0 pl-2 bg-white dark:bg-dark-surface border border-line dark:border-dark-line rounded-lg text-sm text-ink dark:text-white focus:ring-1 focus:ring-primary focus:border-primary focus:outline-none disabled:opacity-50';

/** The job's current settings for these columns (its own, else the default) as a draft. */
export function stageEmailDraft(job: Pick<Job, 'stageEmails'>, columns: Stage[]): StageEmailDraft {
  return Object.fromEntries(columns.filter((s) => s !== 'new').map((s) => [s, stageEmail(job, s) ?? { template: '', mode: 'ask' }]));
}

/** What to store on the job: only the stages on the board whose setting differs from the default. */
export function cleanStageEmails(draft: StageEmailDraft, columns: Stage[]): Partial<Record<Stage, StageEmail>> {
  return Object.fromEntries(
    columns.flatMap((s) => {
      const v = draft[s];
      if (!v) return [];
      const def = stageEmail(undefined, s) ?? { template: '', mode: 'ask' };
      return v.template === def.template && (v.mode === def.mode || !v.template) ? [] : [[s, v]];
    }),
  ) as Partial<Record<Stage, StageEmail>>;
}

type Props = {
  columns: Stage[];
  nameOf: (s: Stage) => string;
  value: StageEmailDraft;
  onChange: (next: StageEmailDraft) => void;
};

/**
 * Pipeline settings > "Email on stage change": per column, which template the move dialog offers and whether it is
 * ticked already (`auto`) or left for HR to tick (`ask`). New has none: cards land there when they apply.
 */
export function StageEmailsSection({ columns, nameOf, value, onChange }: Props) {
  const t = useT();
  const [lang] = useLang();
  const prompts = useStore((s) => s.prompts);
  // The interview invitation / reschedule need an interview: they go out from the schedule dialog, not on a move.
  const templates = useMemo(() => prompts.filter((p) => p.id.startsWith('email-') && !INTERVIEW_TEMPLATES.includes(p.id)), [prompts]);
  const set = (s: Stage, patch: Partial<StageEmail>) => onChange({ ...value, [s]: { ...(value[s] ?? { template: '', mode: 'ask' }), ...patch } });

  return (
    <section className="flex flex-col gap-2" data-testid="stage-emails">
      <h4 className="font-bold text-slate-800 dark:text-white">{t('pipeline.email.title')}</h4>
      <p className="text-xs text-ink-muted">{t('pipeline.email.hint')}</p>
      <p className="text-xs text-ink-muted">{t('pipeline.email.inviteNote')}</p>
      {columns.includes('offer') && <p className="text-xs text-ink-muted">{t('pipeline.email.offerNote')}</p>}
      <ul className="flex flex-col divide-y divide-hairline dark:divide-dark-raised rounded-xl border border-line dark:border-dark-line">
        {columns.filter((s) => s !== 'new').map((s) => {
          const v = value[s] ?? { template: '', mode: 'ask' as const };
          return (
            <li key={s} data-testid={`stage-email-${s}`} className="flex items-center gap-2 px-3 py-2 flex-wrap">
              <span aria-hidden="true" className="size-2.5 rounded-full shrink-0" style={{ background: STAGE_COLOR[s] }} />
              <span className="font-semibold flex-1 min-w-[120px] truncate">{nameOf(s)}</span>
              <select
                aria-label={t('pipeline.email.templateFor', { stage: nameOf(s) })}
                className={`${FIELD} w-[220px] max-w-full`}
                value={v.template}
                onChange={(e) => set(s, { template: e.target.value })}
              >
                <option value="">{t('pipeline.email.none')}</option>
                {templates.map((p) => <option key={p.id} value={p.id}>{templateName(p, lang)}</option>)}
              </select>
              <select
                aria-label={t('pipeline.email.modeFor', { stage: nameOf(s) })}
                className={`${FIELD} w-[150px]`}
                value={v.template ? v.mode : 'off'}
                disabled={!v.template}
                onChange={(e) => set(s, { mode: e.target.value as StageEmail['mode'] })}
              >
                {!v.template && <option value="off">{t('pipeline.email.mode.off')}</option>}
                <option value="ask">{t('pipeline.email.mode.ask')}</option>
                <option value="auto">{t('pipeline.email.mode.auto')}</option>
              </select>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
