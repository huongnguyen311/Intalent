import { useCallback } from 'react';
import { localizeActivityDetail, parseStageChange } from '../../domain/activityText';
import { jobStageLabel } from '../../domain/pipelineConfig';
import type { Activity } from '../../domain/types';
import { useLang, useT, type TKey } from '../../i18n/i18n';
import { useStore } from '../../store/store';

/**
 * An activity's detail line as people read it: stage moves name the columns the way the board does
 * ("HR Screening → 1st Interview", the job's own names first) instead of the stored ids; the common English lines
 * (emails, interviews, rounds, pool adds) in the UI language; anything else as logged.
 */
export function useActivityDetail(): (a: Activity) => string {
  const t = useT();
  const [lang] = useLang();
  const jobs = useStore((s) => s.jobs);
  return useCallback((a: Activity) => {
    const move = parseStageChange(a);
    if (!move) return localizeActivityDetail(a, t, lang);
    const job = jobs.find((j) => j.id === a.jobId);
    const name = (s: Parameters<typeof jobStageLabel>[1]) => jobStageLabel(job, s, lang);
    const head = move.from ? t('activity.stageChange', { from: name(move.from), to: name(move.to) }) : t('activity.movedTo', { stage: name(move.to) });
    const code = move.code ? ` [${t(`reject.${move.code}` as TKey)}]` : '';
    return `${head}${code}${move.note ? `: ${move.note}` : ''}`;
  }, [t, lang, jobs]);
}
