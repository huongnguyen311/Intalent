import { useEffect, useMemo, useState } from 'react';
import { Drawer } from '../../components/Drawer';
import { MenuItem, Popover } from '../../components/Popover';
import { toast } from '../../components/Toast';
import { defaultPipelineOf, sameSetup, type PipelineSetup } from '../../domain/defaultPipeline';
import { FIXED_END, FIXED_START, jobStageLabel, middleStages, OPTIONAL_STAGES, RULE_REJECT_CODES, suggestedRules } from '../../domain/pipelineConfig';
import { END_STAGES, isCustomStage, stageLabel } from '../../domain/stages';
import type { AutomationRule, Job, RejectCode, Stage } from '../../domain/types';
import { useLang, useT } from '../../i18n/i18n';
import { useStore } from '../../store/store';
import { STAGE_COLOR } from '../jobs/JobBits';
import { INAPPS_PIPELINE, INAPPS_STAGE_NAMES } from '../../domain/rounds';
import { ApplyDefaultDialog } from './ApplyDefaultDialog';
import { cleanStageEmails, stageEmailDraft, StageEmailsSection, type StageEmailDraft } from './StageEmailsSection';

/** `job`: that job's settings; omitted: the workspace default pipeline (new jobs start from it; see domain/defaultPipeline). */
type Props = { job?: Job; open: boolean; onClose: () => void };

const FIELD =
  'h-9 py-0 pl-2 bg-white dark:bg-dark-surface border border-line dark:border-dark-line rounded-lg text-sm text-ink dark:text-white focus:ring-1 focus:ring-primary focus:border-primary focus:outline-none';
const ICON_BTN =
  'size-7 rounded-full flex items-center justify-center text-ink-muted hover:text-primary hover:bg-background-light dark:hover:bg-white/5 disabled:opacity-30 disabled:pointer-events-none';

let seq = 0;
const newId = () => `r-${Date.now().toString(36)}-${++seq}`;

/**
 * Pipeline settings of one job, or of the workspace default: the board's columns (add, rename, reorder, remove; New,
 * Hired and Rejected always stay), the SLA (days) of each column, stage automation rules ("in New with AI score of at
 * least 70, move to Screening") and the email offered on each stage change. Saving the default asks which jobs to
 * apply it to (ApplyDefaultDialog).
 */
export function PipelineConfigDrawer({ job, open, onClose }: Props) {
  const t = useT();
  const [lang] = useLang();
  const updateJob = useStore((s) => s.updateJob);
  const runAutomations = useStore((s) => s.runAutomations);
  const setDefaultPipeline = useStore((s) => s.setDefaultPipeline);
  const applyPipelineSetup = useStore((s) => s.applyPipelineSetup);
  const applications = useStore((s) => s.applications);
  const storedDefault = useStore((s) => s.defaultPipeline);
  const def = useMemo(() => defaultPipelineOf({ defaultPipeline: storedDefault }), [storedDefault]);
  const jobApps = useMemo(() => (job ? applications.filter((a) => a.jobId === job.id) : []), [applications, job]);

  const [mid, setMid] = useState<Stage[]>([]);
  const [withdrawn, setWithdrawn] = useState(false);
  const [names, setNames] = useState<Partial<Record<Stage, string>>>({});
  const [sla, setSla] = useState<Partial<Record<Stage, number>>>({});
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [applyNow, setApplyNow] = useState(false);
  // "Apply InApps process" / "Use default pipeline" wait for a confirmation when they would change the current setup.
  const [ask, setAsk] = useState<'inapps' | 'default' | null>(null);
  const [stageEmails, setStageEmails] = useState<StageEmailDraft>({});
  // Saving the default first asks which jobs to apply it to; the edited setup waits here meanwhile.
  const [pending, setPending] = useState<PipelineSetup | null>(null);
  // Which template the user applied in this session: decides the job's "customized" marker on save.
  const [used, setUsed] = useState<'inapps' | 'default' | null>(null);

  /** Loads a setup into the form. InApps names show in the UI language (jobStageLabel), so they save in it too. */
  const load = (src: Partial<PipelineSetup>, freshRules = false) => {
    setMid(middleStages(src));
    setWithdrawn(!!src.pipeline?.includes('withdrawn'));
    setNames(Object.fromEntries(Object.entries(src.stageNames ?? {}).map(([s, v]) => [s, v?.trim() ? jobStageLabel(src, s as Stage, lang) : v])));
    setSla({ ...src.stageSla });
    setRules((src.automations ?? []).map((r) => (freshRules ? { ...r, id: newId() } : r)));
    setStageEmails(stageEmailDraft(src, [...FIXED_START, ...OPTIONAL_STAGES, ...FIXED_END, 'withdrawn']));
  };

  useEffect(() => {
    if (!open) return;
    load(job ?? def);
    setApplyNow(false);
    setAsk(null);
    setPending(null);
    setUsed(null);
    // Reloads on open (and when the job changes), never while the user edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, job]);

  const columns: Stage[] = [...FIXED_START, ...mid, ...FIXED_END, ...(withdrawn ? (['withdrawn'] as Stage[]) : [])];
  const on = (s: Stage) => columns.includes(s);
  const nameOf = (s: Stage) => names[s]?.trim() || stageLabel(s, lang);
  const occupied = (s: Stage) => jobApps.filter((a) => a.stage === s).length;
  // Only the standard rounds can be added (Assessment included): no custom columns or Withdrawn (old jobs that have them can still remove them).
  const addable: Stage[] = OPTIONAL_STAGES.filter((s) => !isCustomStage(s) && !mid.includes(s));

  const moveCol = (s: Stage, dir: -1 | 1) =>
    setMid((cur) => {
      const i = cur.indexOf(s);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= cur.length) return cur;
      const next = [...cur];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const removeCol = (s: Stage) => (s === 'withdrawn' ? setWithdrawn(false) : setMid((cur) => cur.filter((x) => x !== s)));
  const addCol = (s: Stage) => {
    if (s === 'withdrawn') {
      setWithdrawn(true);
      return;
    }
    // A new column goes before Offer when the job has one, else at the end of the middle.
    setMid((cur) => {
      const at = cur.indexOf('offer');
      return at < 0 ? [...cur, s] : [...cur.slice(0, at), s, ...cur.slice(at)];
    });
    // A reused custom slot starts unnamed.
    if (isCustomStage(s)) setNames((n) => ({ ...n, [s]: '' }));
  };

  // The InApps process (draft template, see domain/rounds): its rounds become the middle columns, with its names.
  // Dropped columns that still hold cards stay on the board until emptied, exactly like removing them by hand.
  const inappsDiffers = mid.length !== INAPPS_PIPELINE.length || mid.some((s, i) => s !== INAPPS_PIPELINE[i]);
  const inappsDropped = mid.filter((s) => !INAPPS_PIPELINE.includes(s));
  const applyInapps = () => {
    setMid([...INAPPS_PIPELINE]);
    setNames((cur) => ({ ...cur, ...INAPPS_STAGE_NAMES[lang] }));
    setAsk(null);
    setUsed('inapps');
  };
  const askInapps = () => (inappsDiffers ? setAsk('inapps') : applyInapps());
  // "Use default pipeline" (a job only): the whole setup becomes the workspace default's, rules with ids of their own.
  const defaultMid = middleStages(def);
  const defaultDropped = mid.filter((s) => !defaultMid.includes(s));
  const applyDefault = () => {
    load(def, true);
    setAsk(null);
    setUsed('default');
  };
  const askDefault = () => (sameSetup(buildSetup(), def) ? applyDefault() : setAsk('default'));
  const dropped = ask === 'default' ? defaultDropped : inappsDropped;

  const patchRule = (id: string, patch: Partial<AutomationRule>) => setRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  // A rule touching a removed column never fires; flag it instead of silently dropping it.
  const ruleBroken = (r: AutomationRule) => !on(r.from) || !on(r.to) || r.from === r.to || (r.when !== 'on_enter' && (r.score === undefined || Number.isNaN(r.score)));
  /** A rule that rejects must say why (reported as the reject reason); "Other" is never assumed for it. */
  const needsCode = (r: AutomationRule) => r.to === 'rejected' && !r.rejectCode;

  /** The form as a setup to store: SLA, names and stage emails only for columns on the board. */
  function buildSetup(): PipelineSetup {
    const cleanSla = Object.fromEntries(Object.entries(sla).filter(([s, d]) => on(s as Stage) && d && d > 0)) as Partial<Record<Stage, number>>;
    // Keep a name only where it differs from the standard label; a custom column always keeps one.
    const cleanNames = Object.fromEntries(
      columns.flatMap((s) => {
        const v = names[s]?.trim();
        if (v && v !== stageLabel(s, lang)) return [[s, v]];
        return isCustomStage(s) ? [[s, stageLabel(s, lang)]] : [];
      }),
    ) as Partial<Record<Stage, string>>;
    const cleanRules = rules.map((r) => (r.to === 'rejected' ? r : { ...r, rejectCode: undefined }));
    return {
      pipeline: [...mid, ...(withdrawn ? (['withdrawn'] as Stage[]) : [])],
      stageNames: cleanNames,
      stageSla: cleanSla,
      automations: cleanRules,
      stageEmails: cleanStageEmails(stageEmails, columns),
    };
  }

  const save = () => {
    if (rules.some(needsCode)) {
      toast(t('pipeline.config.needRejectCode'), 'error');
      return;
    }
    const setup = buildSetup();
    if (!job) {
      setPending(setup);
      return;
    }
    // "Customized" = HR changed this job's pipeline on purpose (or put the InApps process on it); taking the default
    // back ("Use default pipeline" and nothing else changed after) clears it. A save with no change keeps the marker.
    const customized =
      used === 'default' && sameSetup(setup, def) ? false
        : used === 'inapps' || !sameSetup(setup, job) ? true
          : job.pipelineCustomized;
    updateJob(job.id, { ...setup, pipelineCustomized: customized || undefined });
    let moved = 0;
    if (applyNow) for (const a of jobApps) moved += runAutomations(a.id) > 0 ? 1 : 0;
    toast(applyNow ? t('pipeline.config.savedMoved', { n: moved }) : t('pipeline.config.saved'));
    onClose();
  };

  /** Apply step done: the default is saved, then written onto the ticked jobs. */
  const saveDefault = (jobIds: string[]) => {
    if (!pending) return;
    setDefaultPipeline(pending);
    const n = jobIds.length ? applyPipelineSetup(jobIds, pending) : 0;
    toast(n ? t('pipeline.apply.applied', { n }) : t('pipeline.config.defaultSaved'));
    setPending(null);
    onClose();
  };

  return (
    <Drawer open={open} title={job ? t('pipeline.config.title', { title: job.title }) : t('pipeline.config.defaultTitle')} onClose={onClose} guardUnsaved variant="center">
      <div className="flex flex-col gap-6 text-sm">
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-slate-800 dark:text-white">{t('pipeline.config.stages')}</h4>
            <div className="flex items-center gap-2 flex-wrap justify-end">
            {job && (
              <button type="button" onClick={askDefault} className="h-8 px-3 rounded-full border border-line dark:border-dark-line text-xs font-bold flex items-center gap-1 hover:border-primary/50">
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">restart_alt</span>
                {t('pipeline.config.useDefault')}
              </button>
            )}
            <button type="button" onClick={askInapps} className="h-8 px-3 rounded-full border border-line dark:border-dark-line text-xs font-bold flex items-center gap-1 hover:border-primary/50">
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">account_tree</span>
              {t('pipeline.config.inapps')}
            </button>
            {addable.length > 0 && (
              <Popover
                align="right"
                trigger={({ toggle }) => (
                  <button onClick={toggle} className="h-8 px-3 rounded-full border border-line dark:border-dark-line text-xs font-bold flex items-center gap-1 hover:border-primary/50">
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">add</span>
                    {t('pipeline.config.addColumn')}
                  </button>
                )}
              >
                {(close) => (
                  <>
                    {addable.map((s) => (
                      <MenuItem key={s} onClick={() => { close(); addCol(s); }}>{nameOf(s)}</MenuItem>
                    ))}
                  </>
                )}
              </Popover>
            )}
            </div>
          </div>
          <p className="text-xs text-ink-muted">{t(job ? 'pipeline.config.stagesHint' : 'pipeline.config.defaultHint')}</p>
          {ask && (
            <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-900/40 px-3 py-2 text-xs flex items-center gap-2 flex-wrap">
              <span className="flex-1 min-w-[200px] text-amber-900 dark:text-amber-100">
                {ask === 'default'
                  ? t('pipeline.config.useDefaultConfirm', { stages: defaultMid.map((s) => jobStageLabel(def, s, lang)).join(' → ') })
                  : t('pipeline.config.inappsConfirm', { stages: INAPPS_PIPELINE.map((s) => INAPPS_STAGE_NAMES[lang][s]).join(' → ') })}
                {dropped.some((s) => occupied(s) > 0) && <> {t('pipeline.config.inappsStranded')}</>}
              </span>
              <button type="button" onClick={() => setAsk(null)} className="h-7 px-3 rounded-full border border-line dark:border-dark-line bg-white dark:bg-dark-surface text-xs font-bold">{t('common.cancel')}</button>
              <button type="button" onClick={ask === 'default' ? applyDefault : applyInapps} className="h-7 px-3 rounded-full bg-primary hover:bg-primary-hover text-white text-xs font-bold">{t('pipeline.config.inappsApply')}</button>
            </div>
          )}
          {/* DRAFT: InApps' round list is a template until HR confirms it (not shown to users; PM confirms with HR). */}
          <ul className="flex flex-col divide-y divide-hairline dark:divide-dark-raised rounded-xl border border-line dark:border-dark-line">
            {columns.map((s) => {
              const i = mid.indexOf(s);
              const movable = i >= 0;
              const removable = movable || s === 'withdrawn';
              const n = occupied(s);
              return (
                <li key={s} data-testid={`col-${s}`} className="flex items-center gap-2 px-3 py-2">
                  <span aria-hidden="true" className="size-2.5 rounded-full shrink-0" style={{ background: STAGE_COLOR[s] }} />
                  <input
                    aria-label={t('pipeline.config.nameFor', { stage: nameOf(s) })}
                    value={names[s] ?? ''}
                    placeholder={isCustomStage(s) ? t('pipeline.config.customPlaceholder') : stageLabel(s, lang)}
                    onChange={(e) => setNames((cur) => ({ ...cur, [s]: e.target.value }))}
                    className={`${FIELD} flex-1 min-w-0 pr-2 font-semibold placeholder:font-normal placeholder:text-slate-500`}
                  />
                  {!END_STAGES.includes(s) ? (
                    <label className="flex items-center gap-1 text-xs text-ink-muted shrink-0">
                      {t('pipeline.config.sla')}
                      <input
                        type="number"
                        min={0}
                        aria-label={t('pipeline.config.slaFor', { stage: nameOf(s) })}
                        value={sla[s] ?? ''}
                        onChange={(e) => setSla((cur) => ({ ...cur, [s]: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) }))}
                        className={`${FIELD} w-14`}
                      />
                      {t('pipeline.config.days')}
                    </label>
                  ) : (
                    <span className="w-[104px] shrink-0" />
                  )}
                  <span className="flex items-center shrink-0 w-[84px] justify-end">
                    {movable && (
                      <>
                        <button aria-label={t('pipeline.config.moveUp', { stage: nameOf(s) })} disabled={i === 0} onClick={() => moveCol(s, -1)} className={ICON_BTN}>
                          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_upward</span>
                        </button>
                        <button aria-label={t('pipeline.config.moveDown', { stage: nameOf(s) })} disabled={i === mid.length - 1} onClick={() => moveCol(s, 1)} className={ICON_BTN}>
                          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_downward</span>
                        </button>
                      </>
                    )}
                    {removable ? (
                      <button
                        aria-label={t('pipeline.config.removeColumn', { stage: nameOf(s) })}
                        title={n > 0 ? t('pipeline.config.stillHas', { n }) : t('pipeline.config.removeColumn', { stage: nameOf(s) })}
                        onClick={() => removeCol(s)}
                        className={`${ICON_BTN} hover:!text-red-600`}
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
                      </button>
                    ) : (
                      <span title={t('pipeline.config.required')} className="size-7 flex items-center justify-center text-gray-300">
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">lock</span>
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {[...OPTIONAL_STAGES, 'withdrawn' as Stage].filter((s) => !on(s) && occupied(s) > 0).map((s) => (
            <p key={s} className="text-2xs text-amber-600">{nameOf(s)}: {t('pipeline.config.stillHas', { n: occupied(s) })}</p>
          ))}
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-slate-800 dark:text-white">{t('pipeline.config.rules')}</h4>
            <div className="flex gap-2">
              {rules.length === 0 && (
                <button onClick={() => setRules(suggestedRules().map((r) => ({ ...r, id: newId() })))} className="text-xs font-bold text-primary hover:underline">
                  {t('pipeline.config.suggest')}
                </button>
              )}
              <button
                onClick={() => setRules((rs) => [...rs, { id: newId(), enabled: true, from: columns[0], when: 'score_gte', score: 70, to: columns[1] ?? columns[0] }])}
                className="h-8 px-3 rounded-full border border-line dark:border-dark-line text-xs font-bold flex items-center gap-1 hover:border-primary/50"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">add</span>
                {t('pipeline.config.addRule')}
              </button>
            </div>
          </div>
          <p className="text-xs text-ink-muted">{t('pipeline.config.rulesHint')}</p>
          {rules.length === 0 && <p className="text-xs text-muted dark:text-gray-400 italic">{t('pipeline.config.noRules')}</p>}
          <ul className="flex flex-col gap-2">
            {rules.map((r, i) => (
              <li key={r.id} data-testid={`rule-${i}`} className={`rounded-xl border px-3 py-2 flex flex-col gap-2 ${ruleBroken(r) ? 'border-amber-400' : 'border-line dark:border-dark-line'}`}>
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="flex items-center gap-1.5 text-xs font-semibold">
                    <input type="checkbox" checked={r.enabled} onChange={(e) => patchRule(r.id, { enabled: e.target.checked })} className="rounded border-gray-300 text-primary focus:ring-primary" />
                    {t('pipeline.config.ruleOn')}
                  </label>
                  <span className="text-xs text-ink-muted">{t('pipeline.config.when')}</span>
                  <select aria-label={t('pipeline.config.from')} className={FIELD} value={r.from} onChange={(e) => patchRule(r.id, { from: e.target.value as Stage })}>
                    {columns.filter((s) => !END_STAGES.includes(s)).map((s) => <option key={s} value={s}>{nameOf(s)}</option>)}
                  </select>
                  <select aria-label={t('pipeline.config.condition')} className={FIELD} value={r.when} onChange={(e) => patchRule(r.id, { when: e.target.value as AutomationRule['when'] })}>
                    <option value="on_enter">{t('pipeline.config.onEnter')}</option>
                    <option value="score_gte">{t('pipeline.config.scoreGte')}</option>
                    <option value="score_lt">{t('pipeline.config.scoreLt')}</option>
                  </select>
                  {r.when !== 'on_enter' && (
                    <input
                      type="number"
                      min={0}
                      max={100}
                      aria-label={t('pipeline.config.score')}
                      value={r.score ?? ''}
                      onChange={(e) => patchRule(r.id, { score: e.target.value === '' ? undefined : Math.min(100, Math.max(0, Number(e.target.value))) })}
                      className={`${FIELD} w-16`}
                    />
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap pl-6">
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-ink-muted">subdirectory_arrow_right</span>
                  <span className="text-xs text-ink-muted">{t('pipeline.config.to')}</span>
                  <select aria-label={t('pipeline.config.to')} className={FIELD} value={r.to} onChange={(e) => patchRule(r.id, { to: e.target.value as Stage })}>
                    {columns.map((s) => <option key={s} value={s}>{nameOf(s)}</option>)}
                  </select>
                  {r.to === 'rejected' && (
                    <select aria-label={t('pipeline.reject.category')} aria-invalid={needsCode(r)} className={`${FIELD} ${needsCode(r) ? '!border-red-400' : ''}`} value={r.rejectCode ?? ''} onChange={(e) => patchRule(r.id, { rejectCode: (e.target.value || undefined) as RejectCode | undefined })}>
                      <option value="">{t('pipeline.reject.pick')}</option>
                      {(r.rejectCode && !RULE_REJECT_CODES.includes(r.rejectCode) ? [r.rejectCode, ...RULE_REJECT_CODES] : RULE_REJECT_CODES).map((c) => <option key={c} value={c}>{t(`reject.${c}`)}</option>)}
                    </select>
                  )}
                  <button aria-label={t('pipeline.config.removeRule')} title={t('pipeline.config.removeRule')} onClick={() => setRules((rs) => rs.filter((x) => x.id !== r.id))} className="ml-auto size-7 rounded-full flex items-center justify-center text-ink-muted hover:text-red-600">
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">delete</span>
                  </button>
                </div>
                {ruleBroken(r) && <p className="text-2xs text-amber-600">{t('pipeline.config.ruleBroken')}</p>}
                {needsCode(r) && <p className="text-2xs text-red-600">{t('pipeline.config.needRejectCode')}</p>}
                {r.to === 'rejected' && <p className="text-2xs text-ink-muted">{t('pipeline.config.rejectRuleHint')}</p>}
              </li>
            ))}
          </ul>
          {job && rules.length > 0 && (
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={applyNow} onChange={(e) => setApplyNow(e.target.checked)} className="rounded border-gray-300 text-primary focus:ring-primary" />
              {t('pipeline.config.applyNow', { n: jobApps.length })}
            </label>
          )}
        </section>

        <StageEmailsSection columns={columns} nameOf={nameOf} value={stageEmails} onChange={setStageEmails} />

        <div className="flex justify-end gap-2 pt-2 border-t border-line dark:border-dark-raised">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium border border-line dark:border-dark-line rounded-lg hover:border-primary/50">{t('common.cancel')}</button>
          <button onClick={save} className="px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary-hover rounded-lg shadow-sm">{t('pipeline.config.save')}</button>
        </div>
      </div>
      {!job && pending && <ApplyDefaultDialog open next={pending} onCancel={() => setPending(null)} onConfirm={saveDefault} />}
    </Drawer>
  );
}
