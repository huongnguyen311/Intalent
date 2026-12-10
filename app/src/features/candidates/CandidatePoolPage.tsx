import { useEffect, useMemo, useState } from 'react';
import { formatDateTime } from '../../i18n/dates';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppLayout } from '../../components/AppLayout';
import { DateHint } from '../../components/DateHint';
import { Avatar, toneFor } from '../../components/Avatar';
import { downloadCsv } from '../../components/download';
import { MenuItem, Popover } from '../../components/Popover';
import { Pagination } from '../../components/Pagination';
import { toast } from '../../components/Toast';
import { isFixtureMode, MOCKUP_AVATAR_TONES } from '../../data/fixtureMockup';
import { toCsv } from '../../domain/csv';
import {
  activeApplicationsByCandidate,
  ADDED_PRESETS,
  addedPresetRange,
  bestAiScores,
  CANDIDATE_SORTS,
  filterCandidates,
  isQueryActive,
  localDay,
  matchingAddedPreset,
  PAGE_SIZE,
  poolStateFromParams,
  poolStateToParams,
  seniorityRank,
  type CandidateQuery,
  type CandidateSort,
} from '../../domain/filters';
import { cvFreshness, GAPS, lastCvAt, matchesGap } from '../../domain/poolQuality';
import { poolCsvFileName, poolCsvRows } from '../../domain/poolExport';
import { estimateYears } from '../../domain/scoring';
import type { Candidate } from '../../domain/types';
import { assignableUsers, userName } from '../../domain/users';
import { useShowNew } from '../../hooks';
import { formatDate } from '../../i18n/dates';
import { useLang, useT, type TKey } from '../../i18n/i18n';
import { me, useCan, useMe } from '../../store/session';
import { contactAccess } from '../../domain/permissions';
import { useStore } from '../../store/store';
import { IntakeModal } from '../intake/IntakeModal';
import { AddToPipelineModal } from './AddToPipelineModal';
import { PendingReviewBar } from './PendingReviewBar';

const FILTER_BTN =
  'flex items-center gap-2 px-3 py-2 bg-white dark:bg-dark-surface border border-line dark:border-dark-line rounded-lg text-sm font-medium text-ink dark:text-white hover:border-primary/50 transition-colors whitespace-nowrap ';
const FILTER_ON = 'border-primary/60 text-primary';
const TH = 'px-6 py-4 text-xs font-bold text-ink-muted uppercase tracking-wider border-b border-line dark:border-dark-raised  ';
const TD = 'px-6 py-4 whitespace-nowrap ';
/** The table is wider than a 1440px screen: keep the row menu (Add to pipeline, Edit…) in view without scrolling sideways. */
const STICKY_HEAD = 'sticky right-0 bg-background-light dark:bg-dark-surface shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.12)]';
const STICKY_CELL = 'sticky right-0 bg-white dark:bg-dark-surface group-hover:bg-gray-50 dark:group-hover:bg-dark-raised shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.12)]';
/** App mode: the checkbox and name stay pinned on the left while a narrow screen scrolls the table sideways. */
const PIN_CHECK_HEAD = 'sticky left-0 z-[1] w-12 min-w-[48px] bg-background-light dark:bg-dark-surface';
const PIN_CHECK_CELL = 'sticky left-0 z-[1] w-12 min-w-[48px] bg-white dark:bg-dark-surface group-hover:bg-gray-50 dark:group-hover:bg-dark-raised';
const PIN_NAME_HEAD = 'sticky left-12 z-[1] bg-background-light dark:bg-dark-surface shadow-[8px_0_8px_-8px_rgba(0,0,0,0.12)]';
const PIN_NAME_CELL = 'sticky left-12 z-[1] bg-white dark:bg-dark-surface group-hover:bg-gray-50 dark:group-hover:bg-dark-raised shadow-[8px_0_8px_-8px_rgba(0,0,0,0.12)]';
const CHIP = 'px-2 py-0.5 text-xs font-medium bg-gray-100 dark:bg-dark-raised text-ink dark:text-[#e6dddb] rounded border border-line dark:border-dark-line';
const TAG = 'px-1.5 py-px text-2xs font-semibold rounded bg-primary/10 text-primary';
const BADGE = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs';
const CHECKBOX = 'rounded border-gray-300 text-primary focus:ring-primary dark:bg-dark-surface dark:border-dark-line disabled:opacity-40';
const BULK_BTN = 'px-3 py-1.5 text-sm font-medium border border-line dark:border-dark-line rounded-lg hover:border-primary/50 hover:text-primary transition-colors';

const BADGES = {
  gray: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border border-gray-200 dark:border-gray-700',
  green: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300 border border-green-200 dark:border-green-800',
  blue: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-200 dark:border-blue-800',
  purple: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 border border-violet-200 dark:border-violet-800',
  indigo: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800',
  orange: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300 border border-orange-200 dark:border-orange-800',
};

const SENIORITY_BADGE: Record<string, keyof typeof BADGES> = {
  intern: 'gray', junior: 'green', mid: 'blue', middle: 'blue', senior: 'purple', lead: 'indigo', principal: 'orange', architect: 'orange',
};
const ENGLISH_BADGE: Record<string, keyof typeof BADGES> = { advanced: 'green', native: 'green', intermediate: 'blue' };

/** Skill chips are shown while their names fit this budget (at least one), the rest collapse into "+N". */
const SKILL_CHAR_BUDGET = 24;

function splitSkills(skills: string[], budget = SKILL_CHAR_BUDGET): { shown: string[]; hidden: number } {
  let used = 0;
  let n = 0;
  for (const s of skills) {
    if (n > 0 && used + s.length > budget) break;
    used += s.length;
    n += 1;
  }
  return { shown: skills.slice(0, n), hidden: skills.length - n };
}

function FilterButton({ icon, label, wide, compact, open, on, onClick }: {
  icon: string; label: string; wide?: boolean; open?: boolean; on?: boolean; onClick: () => void;
  /** Desktop below 2xl: icon only (label kept for screen readers and as the tooltip), so the bar fits one line. */
  compact?: boolean;
}) {
  return (
    <button onClick={onClick} aria-expanded={open} title={compact ? label : undefined} className={`${FILTER_BTN}${on ? FILTER_ON : ''}`}>
      <span aria-hidden={compact || undefined} className="material-symbols-outlined text-[18px] text-ink-muted">{icon}</span>
      {wide ? <span className="max-w-[150px] truncate">{label}</span> : <span className={compact ? 'md:max-2xl:sr-only' : undefined}>{label}</span>}
      <span className={`material-symbols-outlined text-[18px] text-ink-muted${wide ? ' ml-auto' : ''}`}>expand_more</span>
    </button>
  );
}

type Option = { value: string; label: string };

/** `prefixed`: the button reads "Sort by: Newest", so the choice in force is always visible (the sort menu). */
function FilterMenu({ icon, label, wide, compact, options, value, onChange, anyLabel, testId, highlight, prefixed }: {
  icon: string; label: string; wide?: boolean; compact?: boolean; options: Option[]; value: string; onChange: (v: string) => void;
  anyLabel: string; testId?: string; highlight?: boolean; prefixed?: boolean;
}) {
  const current = options.find((o) => o.value === value);
  const shown = prefixed ? `${label}: ${current?.label ?? anyLabel}` : current?.label ?? label;
  return (
    <Popover
      trigger={({ open, toggle }) => (
        <div data-testid={testId}>
          <FilterButton icon={icon} label={shown} wide={wide} compact={compact} open={open} on={highlight && !!current} onClick={toggle} />
        </div>
      )}
    >
      {(close) => (
        <>
          <MenuItem active={value === ''} onClick={() => { onChange(''); close(); }}>{anyLabel}</MenuItem>
          {options.map((o) => (
            <MenuItem key={o.value} active={o.value === value} onClick={() => { onChange(o.value); close(); }}>{o.label}</MenuItem>
          ))}
        </>
      )}
    </Popover>
  );
}

/** Checkbox list that stays open while several values are picked. */
function MultiFilterMenu({ icon, label, options, values, onChange, anyLabel, wide }: {
  icon: string; label: string; options: Option[]; values: string[]; onChange: (v: string[]) => void; anyLabel: string; wide?: boolean;
}) {
  const picked = options.filter((o) => values.includes(o.value));
  const shown = picked.length === 0 ? label : picked.length === 1 ? picked[0].label : `${label} (${picked.length})`;
  const flip = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  return (
    <Popover trigger={({ open, toggle }) => <FilterButton icon={icon} label={shown} wide={wide} open={open} on={picked.length > 0} onClick={toggle} />}>
      {() => (
        <>
          <MenuItem active={values.length === 0} onClick={() => onChange([])}>{anyLabel}</MenuItem>
          {options.map((o) => (
            <label key={o.value} className="flex items-center gap-2 px-3 py-2 text-sm text-ink dark:text-white hover:bg-background-light dark:hover:bg-white/5 cursor-pointer">
              <input type="checkbox" className={CHECKBOX} checked={values.includes(o.value)} onChange={() => flip(o.value)} />
              {o.label}
            </label>
          ))}
        </>
      )}
    </Popover>
  );
}

const SELECT =
  'w-full px-2 py-1.5 text-sm bg-white dark:bg-dark-surface border border-line dark:border-dark-line rounded-md text-ink dark:text-white focus:border-primary focus:ring-0';

type MoreField =
  | { kind: 'select'; key: string; icon: string; label: string; options: Option[]; value: string; onChange: (v: string) => void }
  | { kind: 'multi'; key: string; icon: string; label: string; options: Option[]; values: string[]; onChange: (v: string[]) => void };

/** Secondary filters behind one "More filters" button; the label counts how many of them are set. */
function MoreFilters({ fields, anyLabel }: { fields: MoreField[]; anyLabel: string }) {
  const t = useT();
  const n = fields.filter((f) => (f.kind === 'select' ? f.value !== '' : f.values.length > 0)).length;
  return (
    <Popover
      trigger={({ open, toggle }) => (
        <div data-testid="pool-more-filters">
          <FilterButton icon="tune" label={n ? t('candidates.filter.moreCount', { n }) : t('candidates.filter.more')} open={open} on={n > 0} onClick={toggle} />
        </div>
      )}
    >
      {() => (
        <div className="w-72 p-3 space-y-3">
          {fields.map((f) => (
            <div key={f.key} className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <span className="material-symbols-outlined text-[16px]">{f.icon}</span>
                {f.kind === 'select' ? <label htmlFor={`more-${f.key}`}>{f.label}</label> : <span id={`more-${f.key}`}>{f.label}</span>}
              </div>
              {f.kind === 'select' ? (
                <select id={`more-${f.key}`} className={SELECT} value={f.value} onChange={(e) => f.onChange(e.target.value)}>
                  <option value="">{anyLabel}</option>
                  {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <div role="group" aria-labelledby={`more-${f.key}`} className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {f.options.map((o) => {
                    const on = f.values.includes(o.value);
                    return (
                      <label key={o.value} className={`flex items-center gap-1 px-2 py-1 text-xs rounded-md border cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40 ${on ? 'border-primary/60 text-primary bg-primary/5' : 'border-line dark:border-dark-line text-ink dark:text-white'}`}>
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={on}
                          onChange={() => f.onChange(on ? f.values.filter((x) => x !== o.value) : [...f.values, o.value])}
                        />
                        {o.label}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}

/**
 * "Added to pool" date range for weekly / monthly CV reports: presets (this week from Monday, this month, last month)
 * or a custom from-to pair of local days, both included.
 */
function AddedDateFilter({ from, to, now, onChange }: {
  from?: string; to?: string; now: Date; onChange: (from: string | undefined, to: string | undefined) => void;
}) {
  const t = useT();
  const [lang] = useLang();
  // Chrome partly follows the input's lang for the date format; the rest follow the browser locale.
  const inputLang = lang === 'vi' ? 'vi-VN' : 'en-GB';
  const preset = matchingAddedPreset(from, to, now);
  const on = !!(from || to);
  // Same day format as the rest of the app ("Nov 15, 2026" / 15/11/2026).
  const day = (iso: string) => formatDate(iso, lang);
  const label = preset
    ? t(`candidates.added.preset.${preset}` as TKey)
    : from && to
      ? `${day(from)} – ${day(to)}`
      : from
        ? t('candidates.added.since', { date: day(from) })
        : to
          ? t('candidates.added.until', { date: day(to) })
          : t('candidates.added.filter');
  return (
    <Popover
      trigger={({ open, toggle }) => (
        <div data-testid="pool-filter-added" title={t('candidates.added.hint')}>
          <FilterButton icon="event" label={label} open={open} on={on} onClick={toggle} />
        </div>
      )}
    >
      {(close) => (
        <div className="w-64">
          <MenuItem active={!on} onClick={() => { onChange(undefined, undefined); close(); }}>{t('candidates.added.any')}</MenuItem>
          {ADDED_PRESETS.map((p) => (
            <MenuItem key={p} active={preset === p} onClick={() => { const r = addedPresetRange(p, now); onChange(r.from, r.to); close(); }}>
              {t(`candidates.added.preset.${p}` as TKey)}
            </MenuItem>
          ))}
          <div className="border-t border-line dark:border-dark-line p-3 space-y-2">
            <div className="text-xs font-semibold text-ink-muted">{t('candidates.added.custom')}</div>
            <label className="flex items-center justify-between gap-2 text-xs text-ink-muted">
              {t('candidates.added.from')}
              <input
                type="date"
                lang={inputLang}
                data-testid="pool-added-from"
                className={`${SELECT} w-36`}
                value={from ?? ''}
                max={to || undefined}
                onChange={(e) => onChange(e.target.value || undefined, to)}
              />
            </label>
            <div className="text-right -mt-1"><DateHint value={from} /></div>
            <label className="flex items-center justify-between gap-2 text-xs text-ink-muted">
              {t('candidates.added.to')}
              <input
                type="date"
                lang={inputLang}
                data-testid="pool-added-to"
                className={`${SELECT} w-36`}
                value={to ?? ''}
                min={from || undefined}
                onChange={(e) => onChange(from, e.target.value || undefined)}
              />
            </label>
            <div className="text-right -mt-1"><DateHint value={to} /></div>
          </div>
        </div>
      )}
    </Popover>
  );
}

/** "Add candidate": upload a CV (the usual path), enter a profile by hand, or keep a contact note. */
function AddCandidateMenu({ onUpload, onManual, onNote }: { onUpload: () => void; onManual: () => void; onNote: () => void }) {
  const t = useT();
  const item = (icon: string, title: TKey, desc: TKey, run: () => void, close: () => void) => (
    <MenuItem onClick={() => { close(); run(); }}>
      <span className="material-symbols-outlined text-[20px] text-primary">{icon}</span>
      <span className="flex flex-col">
        <span className="font-semibold">{t(title)}</span>
        <span className="text-xs text-ink-muted">{t(desc)}</span>
      </span>
    </MenuItem>
  );
  return (
    <Popover
      align="right"
      trigger={({ open, toggle }) => (
        <button
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="menu"
          className="flex items-center gap-2 px-2.5 sm:px-4 py-2 text-sm font-semibold bg-primary hover:bg-primary-hover text-white rounded-lg shadow-sm transition-colors whitespace-nowrap"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">add</span>
          {/* Phones: icon only (the name stays for screen readers), so the button never runs past the screen edge. */}
          <span className="sr-only sm:not-sr-only">{t('candidates.add')}</span>
          <span aria-hidden="true" className="hidden sm:inline material-symbols-outlined text-[18px]">expand_more</span>
        </button>
      )}
    >
      {(close) => (
        <div className="w-72">
          {item('cloud_upload', 'candidates.add.upload', 'candidates.add.uploadDesc', onUpload, close)}
          {item('edit_note', 'candidates.add.manual', 'candidates.add.manualDesc', onManual, close)}
          {item('sticky_note_2', 'candidates.add.note', 'candidates.add.noteDesc', onNote, close)}
        </div>
      )}
    </Popover>
  );
}

function BulkTag({ tags, onApply }: { tags: string[]; onApply: (tag: string) => void }) {
  const t = useT();
  const [draft, setDraft] = useState('');
  const matches = tags.filter((x) => x.toLowerCase().includes(draft.trim().toLowerCase())).slice(0, 8);
  return (
    <Popover trigger={({ toggle }) => <button onClick={toggle} className={BULK_BTN}>{t('candidates.bulk.tag')}</button>}>
      {(close) => {
        const apply = (tag: string) => {
          if (!tag.trim()) return;
          onApply(tag.trim());
          setDraft('');
          close();
        };
        return (
          <div className="p-2 w-60">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); apply(draft); }}>
              <input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={t('candidates.bulk.tagPlaceholder')}
                aria-label={t('candidates.bulk.tagPlaceholder')}
                className="flex-1 min-w-0 px-2 py-1.5 text-sm border border-line dark:border-dark-line dark:bg-dark-surface rounded-md focus:border-primary focus:ring-0"
              />
              <button type="submit" className="px-2 text-sm font-semibold text-primary disabled:opacity-40" disabled={!draft.trim()}>{t('candidates.bulk.tagApply')}</button>
            </form>
            {matches.length > 0 && (
              <div className="mt-1 -mx-2">
                {matches.map((x) => <MenuItem key={x} onClick={() => apply(x)}>{x}</MenuItem>)}
              </div>
            )}
          </div>
        );
      }}
    </Popover>
  );
}

/** App mode: English is the column to drop below 2xl (it stays in More filters and on the profile), so a 1440px screen fits the table. */
const HIDE_NARROW = 'hidden 2xl:table-cell';

const distinct = (vals: (string | undefined)[]) => [...new Set(vals.filter((v): v is string => !!v))];

export function CandidatePoolPage() {
  const t = useT();
  const navigate = useNavigate();
  const showNew = useShowNew();
  const can = useCan();
  // App mode: tighter cell padding and a smaller skill budget so the columns fit without hiding under the pinned Actions column.
  const th = showNew ? TH.replace('px-6', 'px-4') : TH;
  const td = showNew ? TD.replace('px-6', 'px-4') : TD;
  const tdAction = showNew ? TD.replace('px-6', 'px-2') : TD;
  const skillBudget = showNew ? 12 : SKILL_CHAR_BUDGET;
  const [params, setParams] = useSearchParams();
  const candidates = useStore((s) => s.candidates);
  const users = useStore((s) => s.users);
  const uploadBatches = useStore((s) => s.uploadBatches);
  const batches = useMemo(() => [...(uploadBatches ?? [])].reverse(), [uploadBatches]);
  const applications = useStore((s) => s.applications);
  const jobs = useStore((s) => s.jobs);
  const piiUnlocked = useStore((s) => s.ui.piiUnlocked);
  const activities = useStore((s) => s.activities);
  const user = useMe();
  const fixtureTotal = useStore((s) => s.meta?.totals?.dashboard.totalCandidates);

  // Filters, sort and page live in the URL: Back from a profile (or a shared link) restores the same view.
  const { q, sort, page } = useMemo(() => poolStateFromParams(params), [params]);
  // A shared link with a reversed range (from after to) is rewritten in order, matching the label and the filter.
  useEffect(() => {
    const from = params.get('from');
    const to = params.get('to');
    if (from && to && from > to) setParams(poolStateToParams({ q, sort, page }, params), { replace: true });
  }, [params, q, sort, page, setParams]);
  const write = (next: { q?: CandidateQuery; sort?: CandidateSort; page?: number }) =>
    setParams(poolStateToParams({ q: next.q ?? q, sort: next.sort ?? sort, page: next.page ?? 1 }, params), { replace: true });
  const patch = (p: Partial<CandidateQuery>) => write({ q: { ...q, ...p } });
  const setPage = (n: number) => write({ page: n });
  const clearGap = () => write({ q: { ...q, gap: undefined, since: undefined } });
  const clearFilters = () => write({ q: {}, sort: 'newest' });
  const hasFilters = Object.entries(q).some(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== ''));

  const [selected, setSelected] = useState<Set<string>>(new Set());
  /** Candidates queued for the Add to Pipeline modal; null while it is closed. */
  const [pipelineIds, setPipelineIds] = useState<string[] | null>(null);
  const onAddToPipeline = setPipelineIds;
  /** Manual add / contact note form; null while closed. */
  const [intake, setIntake] = useState<'pool' | 'note' | null>(null);
  /** Phones: the filter panel under the search row is collapsed until "Filters" is tapped. */
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Filters set besides the search text (a date range or a gap with its period counts once).
  const activeFilterCount = Object.entries(q).filter(
    ([k, v]) => k !== 'text' && k !== 'since' && !(k === 'addedTo' && q.addedFrom) && (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== ''),
  ).length;

  const active = useMemo(() => activeApplicationsByCandidate(applications), [applications]);
  const now = useMemo(() => new Date(), []);
  const aiScores = useMemo(() => bestAiScores(applications), [applications]);
  const filtered = useMemo(
    () => filterCandidates(candidates, q, sort, now, new Set(active.keys()), aiScores),
    [candidates, q, sort, now, active, aiScores],
  );
  const filtersActive = isQueryActive(q);
  // The mockup fixture shows a 781-row pool while only holding the first 10 rows.
  const overrideTotal = fixtureTotal !== undefined && !filtersActive ? fixtureTotal : undefined;
  const total = overrideTotal ?? filtered.length;
  const start = overrideTotal !== undefined ? 0 : (page - 1) * PAGE_SIZE;
  const rows = filtered.slice(start, start + PAGE_SIZE);

  const seniorities = distinct(candidates.map((c) => c.seniority)).sort((a, b) => seniorityRank(a) - seniorityRank(b));
  const englishLevels = distinct(candidates.map((c) => c.english));
  const owners = distinct(candidates.map((c) => c.cvOwner));
  const tags = distinct(candidates.flatMap((c) => c.tags)).sort();
  const locations = distinct(candidates.map((c) => c.location)).sort();
  const domains = distinct(candidates.flatMap((c) => c.domains)).sort();
  const opt = (vals: string[], label: (v: string) => string = (v) => v): Option[] => vals.map((v) => ({ value: v, label: label(v) }));
  const any = t('candidates.filter.any');
  const flag = (v: boolean | undefined) => (v === undefined ? '' : v ? '1' : '0');
  const unflag = (v: string) => (v === '' ? undefined : v === '1');

  const fixtureSearch = isFixtureMode() ? '?fixture=mockup' : '';
  const poolSearch = params.toString() ? `?${params.toString()}` : '';
  const go = (c: Candidate, edit = false) =>
    navigate(
      { pathname: `/candidates/${c.id}`, search: edit ? `${fixtureSearch ? `${fixtureSearch}&` : '?'}edit=1` : fixtureSearch },
      { state: { poolSearch } },
    );

  /** Anonymized records stay listed for reporting, but cannot be selected or added to a pipeline. */
  const selectable = rows.filter((c) => !c.anonymizedAt);
  const allOnPage = selectable.length > 0 && selectable.every((c) => selected.has(c.id));
  const toggle = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected((cur) => {
      const next = new Set(cur);
      for (const c of selectable) allOnPage ? next.delete(c.id) : next.add(c.id);
      return next;
    });
  const selectedCandidates = candidates.filter((c) => selected.has(c.id));

  // The lock shows contact data only where the user may see it outright: a Recruiter's own CVs and jobs (others are
  // opened one at a time, logged, from the profile); Super Admin / Lead everywhere.
  const contactShown = (c: Candidate) => piiUnlocked && contactAccess(user, c, applications, jobs, activities) === 'full';
  const mask = (s: string, c: Candidate) => (contactShown(c) ? s : '•••••');
  // Unlocked, but this row is outside the Recruiter's own CVs and jobs: a per-row "show" that logs, like the profile.
  const revealable = (c: Candidate) => piiUnlocked && !c.anonymizedAt && contactAccess(user, c, applications, jobs, activities) === 'reveal';
  const reveal = (c: Candidate) => {
    useStore.getState().revealContact(c.id, me());
    toast(t('profile.contactRevealed'));
  };
  const setPii = (unlocked: boolean) => useStore.setState((s) => ({ ui: { ...s.ui, piiUnlocked: unlocked } }));
  const piiButton = (
    <button
      onClick={() => setPii(!piiUnlocked)}
      className="size-8 flex items-center justify-center rounded-lg border border-line dark:border-dark-line text-ink-muted hover:bg-white dark:hover:bg-dark-raised hover:text-primary transition-colors hover:shadow-sm"
      title={t(piiUnlocked ? 'candidates.pii.unlocked' : 'candidates.pii.locked')}
      aria-label={t('candidates.pii.toggle')}
      aria-pressed={piiUnlocked}
    >
      <span className="material-symbols-outlined text-[18px]">{piiUnlocked ? 'lock_open' : 'lock'}</span>
    </button>
  );

  const sortOptions: Option[] = CANDIDATE_SORTS.filter((k) => showNew || (k !== 'updated' && k !== 'aiScore' && k !== 'oldest')).map((k) => ({
    value: k,
    label: t(`candidates.sort.${k}` as TKey),
  }));

  /** The local day in the app's date format ("Nov 30, 2026" / 30/11/2026), like dates elsewhere in the app. */
  const dayLabel = (iso: string) => formatDate(localDay(iso));
  const addedSorted = sort === 'newest' || sort === 'oldest';
  const sortByAdded = () => write({ sort: sort === 'newest' ? 'oldest' : 'newest' });
  const countLabel = !filtersActive
    ? t('candidates.count.all', { n: total })
    : total === 1
      ? t('candidates.count.matchOne')
      : t('candidates.count.match', { n: total });

  const bulkTag = (tag: string) => {
    const store = useStore.getState();
    for (const c of selectedCandidates) if (!c.tags.includes(tag)) store.updateCandidate(c.id, { tags: [...c.tags, tag] }, me());
    toast(t('candidates.bulk.tagged', { tag, count: selectedCandidates.length }));
  };
  const bulkOwner = (to: string) => {
    const store = useStore.getState();
    const moved = selectedCandidates.filter((c) => store.transferOwner(c.id, to, me()).ok).length;
    toast(t('candidates.bulk.ownerChanged', { count: moved, name: userName(users, to) }));
  };
  /** Everything the current filters match (date range included), less anonymized records, which are never exported. */
  const exportable = filtered.filter((c) => !c.anonymizedAt);
  const bulkExport = (list: Candidate[] = selectedCandidates) => {
    // Exporting contact data in bulk is the biggest leak path: Super Admin / Lead only, and logged.
    const withPii = piiUnlocked && can('pii.export');
    const rowsOut = poolCsvRows(list, { withPii, users, jobs, active, t });
    downloadCsv(poolCsvFileName(q.addedFrom, q.addedTo), toCsv(rowsOut));
    if (withPii) useStore.getState().logContactExport(rowsOut.length, me());
    const key = withPii ? 'candidates.bulk.exported' : piiUnlocked ? 'candidates.bulk.exportedNoPiiRole' : 'candidates.bulk.exportedNoPii';
    toast(t(key, { count: rowsOut.length }));
  };

  return (
    <AppLayout title={t('nav.candidatePool')} subtitle={isFixtureMode() ? undefined : t('pool.subtitle')}>
      <div className="flex flex-col h-full bg-background-light dark:bg-dark-canvas overflow-hidden">
        {showNew && <PendingReviewBar />}
        {showNew ? (
          // Desktop: one line (search, skills, CV owner, added date, More filters, sort, Add Candidate). Phones: search,
          // a single "Filters (n)" toggle and Add Candidate; the filters open below on demand.
          <div className="relative bg-white dark:bg-dark-surface border-b border-line dark:border-dark-raised px-4 md:px-8 py-3 z-20 shadow-soft">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-0 md:min-w-[260px] md:max-w-sm group">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted group-focus-within:text-primary transition-colors">
                  <span className="material-symbols-outlined text-[20px]">search</span>
                </span>
                <input
                  className="w-full pl-10 pr-4 py-2 bg-background-light dark:bg-dark-surface border border-transparent focus:bg-white dark:focus:bg-dark-surface border-line dark:border-dark-line focus:border-primary focus:ring-0 rounded-lg text-sm text-ink dark:text-white transition-all placeholder-ink-muted"
                  placeholder={t('candidates.searchShort')}
                  aria-label={t('candidates.search')}
                  title={t('candidates.search')}
                  type="text"
                  value={q.text ?? ''}
                  onChange={(e) => patch({ text: e.target.value })}
                />
              </div>
              <button
                type="button"
                data-testid="pool-filters-toggle"
                onClick={() => setFiltersOpen((o) => !o)}
                aria-expanded={filtersOpen}
                aria-controls="pool-filter-panel"
                className={`md:hidden ${FILTER_BTN}${activeFilterCount ? FILTER_ON : ''}`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-ink-muted">tune</span>
                {activeFilterCount ? t('candidates.filter.mobileCount', { n: activeFilterCount }) : t('candidates.filter.mobile')}
              </button>
              {/* Phones: a full-width panel under the search row, hidden until "Filters" is tapped. Desktop: the
                  controls join the row itself (display: contents). */}
              <div
                id="pool-filter-panel"
                className={`${filtersOpen ? 'flex' : 'hidden'} order-last w-full flex-wrap items-center gap-2 md:contents`}
              >
              {/* Primary filters stay visible; the rest sit behind "More filters". */}
              <div className="relative w-full sm:w-40 shrink-0 group">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted material-symbols-outlined text-[18px] pointer-events-none group-focus-within:text-primary">category</span>
                <input
                  data-testid="pool-filter-stack"
                  className={`w-full pl-9 pr-3 py-2 bg-white dark:bg-dark-surface border rounded-lg text-sm text-ink dark:text-white placeholder-ink-muted focus:border-primary focus:ring-0 ${q.stack ? 'border-primary/60' : 'border-line dark:border-dark-line'}`}
                  placeholder={t('candidates.filter.stackShort')}
                  aria-label={t('candidates.filter.stack')}
                  title={t('candidates.filter.stackHint')}
                  type="text"
                  value={q.stack ?? ''}
                  onChange={(e) => patch({ stack: e.target.value })}
                />
              </div>
              <FilterMenu icon="person" label={t('candidates.filter.owner')} options={opt(owners, (v) => userName(users, v))} value={q.owner ?? ''} onChange={(v) => patch({ owner: v })} anyLabel={any} testId="candidates-cvowner-filter" highlight wide />
              <AddedDateFilter from={q.addedFrom} to={q.addedTo} now={now} onChange={(addedFrom, addedTo) => patch({ addedFrom, addedTo })} />
              <MoreFilters
                anyLabel={any}
                fields={[
                  {
                    kind: 'select', key: 'pipeline', icon: 'view_kanban', label: t('candidates.filter.pipeline'),
                    options: [{ value: '1', label: t('candidates.filter.inPipeline') }, { value: '0', label: t('candidates.filter.notInPipeline') }],
                    value: flag(q.inPipeline), onChange: (v) => patch({ inPipeline: unflag(v) }),
                  },
                  { kind: 'multi', key: 'seniority', icon: 'workspace_premium', label: t('candidates.filter.seniority'), options: opt(seniorities), values: q.seniorities ?? [], onChange: (v) => patch({ seniorities: v }) },
                  { kind: 'select', key: 'english', icon: 'translate', label: t('candidates.filter.english'), options: opt(englishLevels), value: q.english ?? '', onChange: (v) => patch({ english: v }) },
                  {
                    kind: 'select', key: 'open', icon: 'work_history', label: t('candidates.filter.openToWork'),
                    options: [{ value: '1', label: t('candidates.filter.yes') }, { value: '0', label: t('candidates.filter.no') }],
                    value: flag(q.openToWork), onChange: (v) => patch({ openToWork: unflag(v) }),
                  },
                  { kind: 'multi', key: 'tags', icon: 'sell', label: t('candidates.filter.tag'), options: opt(tags), values: q.tags ?? [], onChange: (v) => patch({ tags: v }) },
                  { kind: 'select', key: 'location', icon: 'location_on', label: t('candidates.filter.location'), options: opt(locations), value: q.location ?? '', onChange: (v) => patch({ location: v }) },
                  { kind: 'select', key: 'domain', icon: 'domain', label: t('candidates.filter.domain'), options: opt(domains), value: q.domain ?? '', onChange: (v) => patch({ domain: v }) },
                  // Upload runs, newest first ("04/12 14:05 · Tiên · 12 files"): finds merged profiles the date filter misses.
                  ...(batches.length || q.batch ? [{
                    kind: 'select' as const, key: 'batch', icon: 'upload_file', label: t('candidates.filter.batch'),
                    options: batches.map((b) => ({ value: b.id, label: t('candidates.filter.batchItem', { when: formatDateTime(b.at), who: userName(users, b.by), n: b.files }) })),
                    value: q.batch ?? '', onChange: (v: string) => patch({ batch: v || undefined }),
                  }] : []),
                ]}
              />
              {q.gap && (
                <span data-testid="pool-gap-chip" className="flex items-center gap-1 pl-3 pr-1 py-1.5 rounded-lg bg-primary/10 text-primary text-sm font-semibold whitespace-nowrap">
                  {t(`candidates.gap.${q.gap}` as TKey)}
                  {q.since && <span className="text-xs font-bold opacity-80">· {t(`dash.period.${q.since}` as TKey)}</span>}
                  <button type="button" onClick={clearGap} aria-label={t('candidates.gap.remove')} className="flex items-center rounded p-0.5 hover:bg-primary/15">
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                </span>
              )}
              {hasFilters && (
                <button onClick={clearFilters} className="flex items-center gap-1 px-2 py-2 text-sm font-medium text-ink-muted hover:text-primary transition-colors whitespace-nowrap">
                  <span className="material-symbols-outlined text-[18px]">filter_list_off</span>
                  {t('candidates.filter.clear')}
                </button>
              )}
              <div data-testid="pool-sort" className="md:ml-auto shrink-0">
                  <FilterMenu
                    compact
                    icon="sort"
                    label={t('candidates.filter.sort')}
                    options={sortOptions.filter((o) => o.value !== 'newest')}
                    value={sort === 'newest' ? '' : sort}
                    onChange={(v) => write({ sort: (v || 'newest') as CandidateSort })}
                    anyLabel={t('candidates.sort.dateAdded')}
                    prefixed
                  />
              </div>
              </div>
              <div className="shrink-0">
                <AddCandidateMenu
                  onUpload={() => navigate({ pathname: '/upload', search: fixtureSearch })}
                  onManual={() => setIntake('pool')}
                  onNote={() => setIntake('note')}
                />
              </div>
            </div>
          </div>
        ) : (
        <div className="bg-white dark:bg-dark-surface border-b border-line dark:border-dark-raised p-4 flex flex-col gap-4 z-10 shadow-soft">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4 w-full">
            <div className={`relative w-full ${showNew ? 'md:w-96' : 'md:w-64'} group`}>
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted group-focus-within:text-primary transition-colors">
                <span className="material-symbols-outlined text-[20px]">search</span>
              </span>
              <input
                className="w-full pl-10 pr-4 py-2 bg-background-light dark:bg-dark-surface border border-transparent focus:bg-white dark:focus:bg-dark-surface border-line dark:border-dark-line focus:border-primary focus:ring-0 rounded-lg text-sm text-ink dark:text-white transition-all placeholder-ink-muted"
                placeholder={t('candidates.search')}
                type="text"
                value={q.text ?? ''}
                onChange={(e) => patch({ text: e.target.value })}
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate({ pathname: '/upload', search: fixtureSearch })}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-primary hover:bg-primary-hover text-white rounded-lg shadow-sm transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">add</span>
                {t('candidates.add')}
              </button>
            </div>
          </div>
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 w-full">
            <div className={`flex gap-2 w-full md:w-auto ${showNew ? 'flex-wrap' : 'overflow-x-auto pb-1 md:pb-1 custom-scrollbar'}`}>
              {showNew ? (
                <MultiFilterMenu icon="workspace_premium" label={t('candidates.filter.seniority')} wide options={opt(seniorities)} values={q.seniorities ?? []} onChange={(v) => patch({ seniorities: v })} anyLabel={any} />
              ) : (
                <FilterMenu icon="workspace_premium" label={t('candidates.filter.seniority')} wide options={opt(seniorities)} value={q.seniorities?.[0] ?? ''} onChange={(v) => patch({ seniorities: v ? [v] : [] })} anyLabel={any} />
              )}
              <div className="space-y-1.5 w-64">
                <div className="relative group">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 material-symbols-outlined text-[20px] pointer-events-none group-focus-within:text-primary transition-colors">category</span>
                  <input
                    className="w-full py-2.5 bg-white dark:bg-dark-surface border border-line dark:border-dark-line rounded-xl text-sm text-ink dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:ring-1 focus:ring-primary focus:border-primary focus:outline-none transition-all disabled:opacity-50 disabled:cursor-not-allowed pl-10 pr-4 hover:border-primary/50"
                    placeholder={t('candidates.filter.stack')}
                    title={t('candidates.filter.stackHint')}
                    type="text"
                    value={q.stack ?? ''}
                    onChange={(e) => patch({ stack: e.target.value })}
                  />
                </div>
              </div>
              <FilterMenu icon="translate" label={t('candidates.filter.english')} options={opt(englishLevels)} value={q.english ?? ''} onChange={(v) => patch({ english: v })} anyLabel={any} highlight={showNew} />
              <FilterMenu icon="person" label={t('candidates.filter.owner')} options={opt(owners, (v) => userName(users, v))} value={q.owner ?? ''} onChange={(v) => patch({ owner: v })} anyLabel={any} testId="candidates-cvowner-filter" highlight={showNew} />
              {showNew && (
                <>
                  <MultiFilterMenu icon="sell" label={t('candidates.filter.tag')} options={opt(tags)} values={q.tags ?? []} onChange={(v) => patch({ tags: v })} anyLabel={any} />
                  <FilterMenu
                    icon="work_history"
                    label={t('candidates.filter.openToWork')}
                    options={[{ value: '1', label: t('candidates.filter.yes') }, { value: '0', label: t('candidates.filter.no') }]}
                    value={flag(q.openToWork)}
                    onChange={(v) => patch({ openToWork: unflag(v) })}
                    anyLabel={any}
                    highlight
                    testId="pool-filter-open"
                  />
                  <FilterMenu
                    icon="view_kanban"
                    label={t('candidates.filter.pipeline')}
                    options={[{ value: '1', label: t('candidates.filter.inPipeline') }, { value: '0', label: t('candidates.filter.notInPipeline') }]}
                    value={flag(q.inPipeline)}
                    onChange={(v) => patch({ inPipeline: unflag(v) })}
                    anyLabel={any}
                    highlight
                    testId="pool-filter-pipeline"
                  />
                  <FilterMenu icon="location_on" label={t('candidates.filter.location')} options={opt(locations)} value={q.location ?? ''} onChange={(v) => patch({ location: v })} anyLabel={any} highlight />
                  <FilterMenu icon="domain" label={t('candidates.filter.domain')} options={opt(domains)} value={q.domain ?? ''} onChange={(v) => patch({ domain: v })} anyLabel={any} highlight />
                </>
              )}
              {q.gap && (
                <span data-testid="pool-gap-chip" className="flex items-center gap-1 pl-3 pr-1 py-1.5 rounded-lg bg-primary/10 text-primary text-sm font-semibold whitespace-nowrap">
                  {t(`candidates.gap.${q.gap}` as TKey)}
                  {q.since && <span className="text-xs font-bold opacity-80">· {t(`dash.period.${q.since}` as TKey)}</span>}
                  <button type="button" onClick={clearGap} aria-label={t('candidates.gap.remove')} className="flex items-center rounded p-0.5 hover:bg-primary/15">
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                </span>
              )}
              <button onClick={clearFilters} className="flex items-center gap-1 px-3 py-2 text-sm font-medium text-ink-muted hover:text-primary transition-colors whitespace-nowrap">
                <span className="material-symbols-outlined text-[18px]">filter_list_off</span>
                {t('candidates.filter.clear')}
              </button>
            </div>
            <FilterMenu icon="sort" label={t('candidates.filter.sort')} options={sortOptions} value={sort === 'newest' ? '' : sort} onChange={(v) => write({ sort: (v || 'newest') as CandidateSort })} anyLabel={t('candidates.sort.newest')} />
          </div>
        </div>
        )}

        <div className={`flex-1 bg-background-light dark:bg-dark-canvas p-4 ${showNew ? 'md:p-8' : 'md:p-6'}`}>
          {showNew && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div data-testid="pool-result-count" aria-live="polite" className="text-sm font-medium text-ink-muted">
                {countLabel}
              </div>
              {/* With filters on (date range included), export the whole filtered list, not just the ticked rows. */}
              {filtersActive && exportable.length > 0 && (
                <button data-testid="pool-export-filtered" onClick={() => bulkExport(exportable)} className={`${BULK_BTN} flex items-center gap-1.5 bg-white dark:bg-dark-surface`}>
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">download</span>
                  {t('candidates.bulk.exportFiltered', { n: exportable.length })}
                </button>
              )}
            </div>
          )}
          {showNew && selected.size > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-3 px-4 py-3 bg-white dark:bg-dark-surface border border-primary/40 rounded-xl shadow-sm">
              <span className="text-sm font-medium text-ink dark:text-white">{t('candidates.bulk.selected', { count: selected.size })}</span>
              <button
                onClick={() => onAddToPipeline([...selected])}
                className="px-3 py-1.5 text-sm font-medium bg-primary hover:bg-primary-hover text-white rounded-lg transition-colors"
              >
                {t('candidates.bulk.addToPipeline')}
              </button>
              <BulkTag tags={tags} onApply={bulkTag} />
              {can('reports') && (
                <Popover trigger={({ toggle: open }) => <button onClick={open} className={BULK_BTN}>{t('candidates.bulk.owner')}</button>}>
                  {(close) =>
                    assignableUsers(users).map((u) => (
                      <MenuItem key={u.id} onClick={() => { close(); bulkOwner(u.id); }}>{u.name}</MenuItem>
                    ))
                  }
                </Popover>
              )}
              <button onClick={() => bulkExport()} className={BULK_BTN}>{t('candidates.bulk.export')}</button>
              <button onClick={() => setSelected(new Set())} className="text-sm font-medium text-ink-muted hover:text-primary transition-colors">
                {t('candidates.bulk.clear')}
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-dark-surface rounded-xl border border-line dark:border-dark-raised shadow-sm flex flex-col border-0 shadow-none rounded-none">
            <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-274px)] custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="bg-background-light dark:bg-dark-surface sticky top-0 z-10">
                  <tr>
                    <th className={`${showNew ? `pl-6 pr-2 ${PIN_CHECK_HEAD}` : 'px-6'} py-4 w-12 border-b border-line dark:border-dark-raised`}>
                      <div className="flex items-center">
                        <input className={CHECKBOX} type="checkbox" checked={allOnPage} onChange={toggleAll} aria-label="Select all" />
                      </div>
                    </th>
                    <th className={`${th} ${showNew ? PIN_NAME_HEAD : ''}`}><div className="flex items-center gap-1">{t('candidates.col.name')}</div></th>
                    <th className={th}>
                      <div className="flex items-center gap-2">
                        {t('candidates.col.contact')}
                        {showNew ? piiButton : <span className="material-symbols-outlined text-[14px]" title={t('candidates.pii.protected')}>lock</span>}
                      </div>
                    </th>
                    {/* App mode: the dates sit right after the contact, so they stay on screen on narrower windows. */}
                    {showNew && (
                      <th className={th} aria-sort={addedSorted ? (sort === 'oldest' ? 'ascending' : 'descending') : 'none'}>
                        <button
                          type="button"
                          data-testid="pool-sort-added"
                          onClick={sortByAdded}
                          title={t('candidates.col.addedSort')}
                          className={`flex items-center gap-1 uppercase tracking-wider hover:text-primary ${addedSorted ? 'text-ink dark:text-white' : ''}`}
                        >
                          {t('candidates.col.added')}
                          <span aria-hidden="true" className={`material-symbols-outlined text-[16px] ${addedSorted ? '' : 'opacity-40'}`}>
                            {sort === 'oldest' ? 'arrow_upward' : 'arrow_downward'}
                          </span>
                        </button>
                      </th>
                    )}
                    {showNew && <th className={th}>{t('candidates.col.updated')}</th>}
                    <th className={th}><div className="flex items-center gap-1">{t('candidates.col.seniority')}</div></th>
                    <th className={th}><div className="flex items-center gap-1">{t('candidates.col.stack')}</div></th>
                    <th className={`${th} ${showNew ? HIDE_NARROW : ''}`}><div className={`flex items-center gap-1 ${showNew ? 'max-w-[72px]' : ''}`}>{t('candidates.col.english')}</div></th>
                    <th className={th}><div className="flex items-center gap-1">{t(showNew ? 'candidates.col.open' : 'candidates.col.openToWork')}</div></th>
                    {!showNew && <th className={th}><div className="flex items-center gap-1">{t('candidates.col.owner')}</div></th>}
                    <th className={`${showNew ? 'px-2' : 'px-6'} py-4 w-12 border-b border-line dark:border-dark-raised text-xs font-bold text-ink-muted uppercase tracking-wider text-center ${showNew ? STICKY_HEAD : ''}`}>{showNew ? <span className="sr-only">{t('candidates.col.actions')}</span> : t('candidates.col.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline dark:divide-dark-raised">
                  {rows.map((c) => {
                    const { shown, hidden } = splitSkills(c.skills, skillBudget);
                    const anon = !!c.anonymizedAt;
                    const gaps = anon ? [] : GAPS.filter((g) => g !== 'stale' && matchesGap(c, g, now));
                    const fresh = cvFreshness(c, now);
                    return (
                      <tr key={c.id} data-testid={`pool-row-${c.id}`} onClick={() => go(c)} className={`hover:bg-gray-50 dark:hover:bg-white/5 transition-colors group cursor-pointer ${anon ? 'opacity-60' : ''}`}>
                        <td className={`${showNew ? `pl-6 pr-2 ${PIN_CHECK_CELL}` : 'px-6'} py-4 whitespace-nowrap`} onClick={(e) => e.stopPropagation()}>
                          <input className={CHECKBOX} type="checkbox" checked={selected.has(c.id)} disabled={anon} onChange={() => toggle(c.id)} aria-label={`Select ${c.name}`} />
                        </td>
                        <td className={`${td} ${showNew ? PIN_NAME_CELL : ''}`}>
                          <div className="flex items-center gap-3">
                            <Avatar name={c.name} tone={MOCKUP_AVATAR_TONES[c.id] ?? toneFor(c.name)} />
                            <div className={showNew ? 'min-w-0 max-w-[170px]' : ''}>
                              <div className="flex items-center gap-1">
                                <div className={`ty-cell-main font-bold text-ink dark:text-white ${showNew ? 'truncate' : ''}`} title={showNew ? c.name : undefined}>{c.name}</div>
                                {showNew && gaps.length > 0 && (
                                  <span
                                    data-testid={`pool-quality-${c.id}`}
                                    className="material-symbols-outlined text-[16px] text-amber-500 flex-shrink-0"
                                    title={t('candidates.quality', { list: gaps.map((g) => t(`candidates.gap.${g}` as TKey)).join(', ') })}
                                  >
                                    error
                                  </span>
                                )}
                              </div>
                              {anon && showNew ? (
                                <span className="inline-block mt-0.5 px-1.5 py-px text-2xs font-semibold rounded bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200" title={t('candidates.anonymizedHint')}>
                                  {t('candidates.anonymized')}
                                </span>
                              ) : (
                                <div className={`text-xs text-ink-muted ${showNew ? 'truncate' : ''}`} title={showNew ? c.title : undefined}>{c.title}</div>
                              )}
                              {showNew && c.tags.length > 0 && (
                                <div className="flex gap-1 mt-1" title={c.tags.join(', ')}>
                                  {c.tags.slice(0, 2).map((x) => <span key={x} className={TAG}>{x}</span>)}
                                  {c.tags.length > 2 && <span className={TAG}>+{c.tags.length - 2}</span>}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className={td} onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-3">
                            <div className="flex flex-col gap-0.5 relative">
                              <span className={`text-sm text-ink dark:text-white ${showNew ? 'block max-w-[200px] truncate' : ''}`} title={showNew && contactShown(c) ? c.email : undefined}>{anon ? '—' : mask(c.email, c)}</span>
                              <span className="text-xs text-ink-muted ">{anon ? '' : mask(c.phone, c)}</span>
                            </div>
                            {revealable(c) && (
                              <button
                                type="button"
                                onClick={() => reveal(c)}
                                title={t('candidates.pii.revealRow')}
                                aria-label={`${t('candidates.pii.revealRow')}: ${c.name}`}
                                className="size-7 flex items-center justify-center rounded-lg text-ink-muted hover:text-primary hover:bg-primary/5 transition-colors"
                              >
                                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">lock_open</span>
                              </button>
                            )}
                            {revealable(c) && (
                              <span data-testid={`pool-reveal-logged-${c.id}`} title={t('candidates.pii.loggedHint')} className="-ml-2 text-2xs font-medium text-ink-muted whitespace-nowrap">
                                {t('candidates.pii.logged')}
                              </span>
                            )}
                            {!showNew && piiButton}
                          </div>
                        </td>
                        {showNew && (
                          <td className={td}>
                            <span data-testid={`pool-added-${c.id}`} className="text-sm text-ink dark:text-[#e6dddb]">{dayLabel(c.createdAt)}</span>
                          </td>
                        )}
                        {showNew && (
                          <td className={td}>
                            <span
                              className={`text-sm ${fresh === 'stale' ? 'text-red-600 dark:text-red-400 font-semibold' : fresh === 'aging' ? 'text-amber-600 dark:text-amber-400' : 'text-ink dark:text-[#e6dddb]'}`}
                              title={fresh === 'fresh' ? undefined : t(`candidates.updated.${fresh}` as TKey)}
                            >
                              {/* Same day as "Added" and still fresh: a dash, not the same date twice in a row. */}
                              {fresh === 'fresh' && localDay(lastCvAt(c)) === localDay(c.createdAt)
                                ? <span className="text-stone-400" title={t('candidates.updated.same')}>—</span>
                                : dayLabel(lastCvAt(c))}
                            </span>
                          </td>
                        )}
                        <td className={td}>
                          <span className={`${BADGE} font-semibold ${BADGES[SENIORITY_BADGE[c.seniority.toLowerCase()] ?? 'gray']}`}>
                            <span className="size-1.5 rounded-full bg-current"></span>{c.seniority}
                          </span>
                          {showNew && !!c.experience?.length && estimateYears(c) > 0 && (
                            <div className="mt-1 text-xs text-ink-muted">{t('candidates.years', { n: estimateYears(c) })}</div>
                          )}
                        </td>
                        <td className={td}>
                          <div className="flex flex-nowrap gap-1.5 max-w-[300px]">
                            {shown.map((s) => <span key={s} className={`${CHIP} whitespace-nowrap`}>{s}</span>)}
                            {hidden > 0 && <span className={`${CHIP} flex-shrink-0`}>+{hidden}</span>}
                          </div>
                        </td>
                        <td className={`${td} ${showNew ? HIDE_NARROW : ''}`}>
                          <span className={`${BADGE} font-medium ${BADGES[ENGLISH_BADGE[c.english.toLowerCase()] ?? 'gray']}`}>
                            <span className="size-1.5 rounded-full bg-current"></span>{c.english}
                          </span>
                        </td>
                        <td className={td}>
                          {showNew ? (
                            <span data-testid={`pool-open-${c.id}`} className={`${BADGE} font-medium ${c.openToWork ? BADGES.green : BADGES.gray}`}>
                              <span className="size-1.5 rounded-full bg-current"></span>
                              {t(c.openToWork ? 'candidates.open.short.yes' : 'candidates.open.short.no')}
                            </span>
                          ) : (
                            <div className="pointer-events-none opacity-60">
                              <div className="flex flex-col gap-2 ">
                                <div className="flex items-center gap-3 mt-1">
                                  <label className="relative inline-flex items-center cursor-pointer">
                                    <input className="sr-only peer" type="checkbox" checked={Boolean(c.openToWork)} readOnly tabIndex={-1} aria-label="Open to Work" />
                                    <div className="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary/20 dark:peer-focus:ring-primary/40 rounded-full peer dark:bg-dark-raised peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-primary"></div>
                                  </label>
                                </div>
                              </div>
                            </div>
                          )}
                        </td>
                        {!showNew && (
                          <td className={td}>
                            <span data-testid={`candidate-cvowner-${c.id}`} className="text-sm text-ink dark:text-[#e6dddb] whitespace-nowrap">{userName(users, c.cvOwner)}</span>
                          </td>
                        )}
                        <td className={`${tdAction}text-center ${showNew ? STICKY_CELL : ''}`} onClick={(e) => e.stopPropagation()}>
                          <Popover
                            wrapperClass="relative inline-block text-left"
                            align="right"
                            trigger={({ toggle: open }) => (
                              <button onClick={open} aria-label={`Actions for ${c.name}`} className="text-ink-muted hover:text-ink dark:hover:text-white transition-colors">
                                <span className="material-symbols-outlined">more_vert</span>
                              </button>
                            )}
                          >
                            {(close) => (
                              <>
                                <MenuItem onClick={() => { close(); go(c); }}>{t('candidates.menu.view')}</MenuItem>
                                {!anon && <MenuItem onClick={() => { close(); onAddToPipeline([c.id]); }}>{t('candidates.menu.addToPipeline')}</MenuItem>}
                                {!anon && <MenuItem onClick={() => { close(); go(c, true); }}>{t('candidates.menu.edit')}</MenuItem>}
                              </>
                            )}
                          </Popover>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length === 0 && (
                <div className="py-16 flex flex-col items-center gap-3 text-sm text-ink-muted">
                  {t('candidates.empty')}
                  {showNew && filtersActive && (
                    <button onClick={clearFilters} className="px-3 py-1.5 font-semibold text-primary border border-primary/40 rounded-lg hover:bg-primary/5">
                      {t('candidates.empty.clear')}
                    </button>
                  )}
                </div>
              )}
            </div>
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} noun="candidates" onPage={setPage} />
          </div>
        </div>
      </div>
      {showNew && (
        <AddToPipelineModal open={pipelineIds !== null} onClose={() => setPipelineIds(null)} candidateIds={pipelineIds ?? []} />
      )}
      {showNew && <IntakeModal open={intake !== null} initialMode={intake ?? undefined} onClose={() => setIntake(null)} />}
    </AppLayout>
  );
}
