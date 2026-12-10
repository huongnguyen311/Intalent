import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppLayout } from '../../components/AppLayout';
import { interviewTime, localStamp } from '../../domain/hiring';
import type { Application, Interview, Job } from '../../domain/types';
import { useLang, useT, type TKey } from '../../i18n/i18n';
import { roundLabel } from '../../domain/rounds';
import { RoundResultBadge } from '../hiring/RoundResult';
import { useMe } from '../../store/session';
import { useStore } from '../../store/store';
import { initials } from '../../components/Avatar';
import { ApplicationDrawer } from '../pipeline/ApplicationDrawer';
import { InterviewCalendar, ViewSwitch, type CalRow, type InterviewView } from './InterviewCalendar';
import { JobStageProvider } from '../pipeline/jobStageContext';
import { useStageMove } from '../pipeline/useStageMove';

type Row = { iv: Interview; app: Application; job?: Job; name: string };

const MODE_ICON = { online: 'videocam', onsite: 'apartment', phone: 'call' } as const;

type IvStatus = 'upcoming' | 'due' | 'sent';
type StatusFilter = 'all' | IvStatus;

/** One colour per state, shared by the list, the summary cards and the calendar: info blue, warning amber, success green. */
const STATUS_META: Record<IvStatus, { label: TKey; pill: string; dot: string; tone: CalRow['tone'] }> = {
  upcoming: { label: 'myInterviews.status.upcoming', pill: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300', dot: 'bg-blue-500', tone: 'blue' },
  due: { label: 'myInterviews.needsScore', pill: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', dot: 'bg-amber-500', tone: 'amber' },
  sent: { label: 'myInterviews.scored', pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', dot: 'bg-emerald-600', tone: 'green' },
};

/**
 * Every interview the signed-in user sits on, as a list (upcoming first, then past) or a week/month calendar.
 * `?view=list|week|month` and `?d=YYYY-MM-DD` keep the choice and the shown range in the URL.
 */
export function MyInterviewsPage() {
  const t = useT();
  const [lang] = useLang();
  const user = useMe();
  const applications = useStore((s) => s.applications);
  const candidates = useStore((s) => s.candidates);
  const jobs = useStore((s) => s.jobs);
  const users = useStore((s) => s.users);
  const [params, setParams] = useSearchParams();
  const viewParam = params.get('view');
  // The calendar week is the default; `?view=month` and `?view=list` pick the others.
  const view: InterviewView = viewParam === 'month' || viewParam === 'list' ? viewParam : 'week';
  const cursor = /^\d{4}-\d{2}-\d{2}$/.test(params.get('d') ?? '') ? params.get('d')! : localStamp(new Date()).slice(0, 10);
  const setView = (v: InterviewView, d = cursor) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.delete('app');
        if (v === 'week') n.delete('view');
        else n.set('view', v);
        if (v === 'list') n.delete('d');
        else n.set('d', d);
        return n;
      },
      { replace: true },
    );
  const [open, setOpen] = useState<{ appId: string; job: Job; ivId?: string } | null>(() => {
    // `?app=<id>` (from the to-do list) opens that application on the user's round still waiting for their scorecard.
    const id = params.get('app');
    const s = useStore.getState();
    const app = id ? s.applications.find((a) => a.id === id) : undefined;
    const job = app && s.jobs.find((j) => j.id === app.jobId);
    const mine = (app?.interviews ?? []).filter((iv) => iv.interviewers.includes(user.id) && iv.status !== 'cancelled');
    // `&round=<id>` (the scorecard link in the panel's invitation email) opens exactly that round.
    const iv = mine.find((x) => x.id === params.get('round')) ?? mine.find((x) => !x.scorecards.some((c) => c.by === user.id)) ?? mine[0];
    return app && job ? { appId: app.id, job, ivId: iv?.id } : null;
  });
  // `?app=` only seeds the first open: once the user closes it or picks another interview, drop it from the URL,
  // otherwise a reload, Back or remount pops the same drawer open again.
  const show = (next: { appId: string; job: Job; ivId?: string } | null) => {
    setOpen(next);
    if (params.has('app'))
      setParams(
        (p) => {
          const n = new URLSearchParams(p);
          n.delete('app');
          n.delete('round');
          return n;
        },
        { replace: true },
      );
  };
  // Same move flow as the pipeline (note dialog, permission check, toast), so "Move to…" here really moves.
  const { move, dialog } = useStageMove();

  const rows = useMemo(() => {
    const out: Row[] = [];
    for (const app of applications) {
      for (const iv of app.interviews ?? []) {
        if (!iv.interviewers.includes(user.id) || iv.status === 'cancelled') continue;
        const c = candidates.find((x) => x.id === app.candidateId);
        out.push({ iv, app, job: jobs.find((j) => j.id === app.jobId), name: c?.name ?? app.candidateId });
      }
    }
    return out;
  }, [applications, candidates, jobs, user.id]);

  const now = localStamp(new Date());
  const upcoming = rows.filter((r) => r.iv.status === 'scheduled' && r.iv.at >= now).sort((a, b) => a.iv.at.localeCompare(b.iv.at));
  const past = rows.filter((r) => !upcoming.includes(r)).sort((a, b) => b.iv.at.localeCompare(a.iv.at));

  const statusOf = (iv: Interview): IvStatus =>
    iv.scorecards.some((c) => c.by === user.id) ? 'sent' : iv.status !== 'scheduled' || iv.at < now ? 'due' : 'upcoming';
  const toneOf = (iv: Interview): CalRow['tone'] => STATUS_META[statusOf(iv)].tone;

  const today = now.slice(0, 10);
  const counts = {
    upcoming: upcoming.length,
    today: upcoming.filter((r) => r.iv.at.startsWith(today)).length,
    due: rows.filter((r) => statusOf(r.iv) === 'due').length,
    sent: rows.filter((r) => statusOf(r.iv) === 'sent').length,
  };

  // Filters (list view): status in the URL so a summary card can link to it; search and format stay local.
  const statusParam = params.get('status');
  const status: StatusFilter = statusParam === 'upcoming' || statusParam === 'due' || statusParam === 'sent' ? statusParam : 'all';
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<'all' | Interview['mode']>('all');
  const setStatus = (next: StatusFilter) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.delete('app');
        n.set('view', 'list');
        n.delete('d');
        if (next === 'all') n.delete('status');
        else n.set('status', next);
        return n;
      },
      { replace: true },
    );
  const needle = q.trim().toLowerCase();
  const keep = (r: Row) =>
    (status === 'all' || statusOf(r.iv) === status) &&
    (mode === 'all' || r.iv.mode === mode) &&
    (!needle || r.name.toLowerCase().includes(needle) || (r.job?.title ?? '').toLowerCase().includes(needle));
  const filtered = status !== 'all' || mode !== 'all' || needle !== '';
  const clear = () => {
    setQ('');
    setMode('all');
    setStatus('all');
  };

  const userName = (id: string) => users.find((u) => u.id === id)?.name ?? id;

  const table = (title: string, list: Row[], empty: string) => (
    <section className="bg-white dark:bg-dark-surface rounded-xl border border-line dark:border-dark-line overflow-hidden">
      <div className="px-4 h-12 flex items-center gap-2 border-b border-line dark:border-dark-line">
        <h2 className="ty-section text-sm font-bold text-ink dark:text-white">
          {title} <span className="text-ink-muted font-medium tabular-nums">({list.length})</span>
        </h2>
      </div>
      {list.length === 0 ? (
        <p className="px-4 py-8 text-sm text-ink-muted text-center">{filtered ? t('myInterviews.noMatch') : empty}</p>
      ) : (
        <>
          <div aria-hidden="true" className="hidden lg:grid grid-cols-[140px_minmax(0,1.6fr)_minmax(0,1fr)_120px_112px_150px_150px] gap-4 px-4 h-9 items-center text-2xs font-semibold uppercase tracking-wide text-ink-muted bg-gray-50 dark:bg-dark-raised border-b border-line dark:border-dark-line">
            <span>{t('myInterviews.col.when')}</span>
            <span>{t('myInterviews.col.candidate')}</span>
            <span>{t('myInterviews.col.round')}</span>
            <span>{t('myInterviews.col.format')}</span>
            <span>{t('myInterviews.col.panel')}</span>
            <span>{t('myInterviews.col.status')}</span>
            <span className="text-right">{t('myInterviews.col.action')}</span>
          </div>
          <ul className="divide-y divide-line dark:divide-dark-line">
            {list.map(({ iv, app, job, name }) => {
              const st = statusOf(iv);
              const meta = STATUS_META[st];
              const isToday = iv.at.startsWith(today);
              const openIt = () => job && show({ appId: app.id, job, ivId: iv.id });
              // A meeting link is long and says nothing on its own; rooms and addresses are worth showing.
              const place = iv.place && !/^https?:\/\//.test(iv.place) ? iv.place : '';
              const [y, m, d] = iv.at.slice(0, 10).split('-').map(Number);
              const date = new Date(y, m - 1, d);
              const loc = lang === 'vi' ? 'vi-VN' : 'en-GB';
              const start = iv.at.slice(11, 16);
              const endAt = new Date(y, m - 1, d, Number(start.slice(0, 2)), Number(start.slice(3, 5)) + (iv.durationMin || 0));
              const end = `${String(endAt.getHours()).padStart(2, '0')}:${String(endAt.getMinutes()).padStart(2, '0')}`;
              const panel = iv.interviewers;
              return (
                <li key={iv.id} className="group relative grid grid-cols-[56px_minmax(0,1fr)] lg:grid-cols-[140px_minmax(0,1.6fr)_minmax(0,1fr)_120px_112px_150px_150px] gap-x-4 gap-y-2 px-4 py-3 items-center hover:bg-gray-50 dark:hover:bg-white/[0.03] transition-colors">
                  {/* When */}
                  <div className="row-span-3 lg:row-span-1 flex items-center gap-3">
                    <div className={`w-12 shrink-0 rounded-lg border text-center py-1 ${isToday && st === 'upcoming' ? 'border-brand-accent/40 bg-orange-50 dark:bg-brand-accent/10' : 'border-line dark:border-dark-line bg-white dark:bg-dark-raised'}`}>
                      <div className="text-2xs font-semibold uppercase text-ink-muted leading-4">{lang === 'vi' ? `T${m}` : date.toLocaleDateString(loc, { month: 'short' })}</div>
                      <div className="text-lg font-bold leading-6 tabular-nums text-ink dark:text-white">{d}</div>
                    </div>
                    <div className="hidden lg:block min-w-0">
                      <div className="text-xs font-medium text-ink-muted">{isToday ? t('myInterviews.today') : date.toLocaleDateString(loc, { weekday: 'short' })}</div>
                      <div className="text-sm font-semibold tabular-nums text-ink dark:text-white whitespace-nowrap">{start}–{end}</div>
                    </div>
                  </div>
                  {/* Candidate (opens the application) */}
                  <div className="min-w-0 flex items-center gap-3">
                    <span aria-hidden="true" className="hidden sm:flex size-8 shrink-0 rounded-full bg-gray-100 dark:bg-white/10 text-ink dark:text-gray-200 text-2xs font-bold items-center justify-center">{initials(name)}</span>
                    <div className="min-w-0">
                      <button type="button" onClick={openIt} className="block max-w-full truncate text-left text-sm font-semibold text-ink dark:text-white hover:text-primary dark:hover:text-orange-400 focus-visible:outline-none focus-visible:underline after:absolute after:inset-0 after:content-['']">
                        {name}
                      </button>
                      <div className="text-xs text-ink-muted truncate">{job?.title}</div>
                      <div className="lg:hidden text-xs text-ink-muted tabular-nums">{interviewTime(iv.at, lang)} · {roundLabel(iv, job, lang)}</div>
                    </div>
                  </div>
                  {/* Round */}
                  <div className="hidden lg:block min-w-0 text-sm text-ink dark:text-gray-200 truncate">{roundLabel(iv, job, lang)}</div>
                  {/* Format */}
                  <div className="hidden lg:flex items-center gap-1.5 min-w-0 text-xs text-ink-muted">
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{MODE_ICON[iv.mode]}</span>
                    <span className="truncate" title={place || undefined}>{t(`interview.mode.${iv.mode}`)}{place ? ` · ${place}` : ''}</span>
                  </div>
                  {/* Panel */}
                  <div className="hidden lg:flex items-center" title={panel.map(userName).join(', ')}>
                    <span className="sr-only">{t('myInterviews.col.panel')}: {panel.map(userName).join(', ')}</span>
                    {panel.slice(0, 3).map((id, i) => (
                      <span key={id} aria-hidden="true" className={`size-7 shrink-0 rounded-full border-2 border-white dark:border-dark-surface text-2xs font-bold flex items-center justify-center ${id === user.id ? 'bg-ink text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-ink dark:bg-dark-raised dark:text-gray-200'} ${i ? '-ml-1.5' : ''}`}>
                        {initials(userName(id))}
                      </span>
                    ))}
                    {panel.length > 3 && <span aria-hidden="true" className="ml-1 text-2xs font-semibold text-ink-muted">+{panel.length - 3}</span>}
                  </div>
                  {/* Status */}
                  <div className="col-start-2 lg:col-start-auto flex flex-wrap items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-xs font-semibold ${meta.pill}`}>
                      <span aria-hidden="true" className={`size-1.5 rounded-full ${meta.dot}`} />
                      {t(meta.label)}
                    </span>
                    {iv.result && <RoundResultBadge result={iv.result} />}
                  </div>
                  {/* Action: above the row-wide link so it stays its own target */}
                  <div className="col-start-2 lg:col-start-auto lg:text-right relative z-[1]">
                    {st === 'due' ? (
                      <button type="button" onClick={openIt} className="h-8 px-3 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors">
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">rate_review</span>
                        {t('myInterviews.action.score')}
                      </button>
                    ) : (
                      <button type="button" onClick={openIt} className="h-8 px-3 rounded-lg border border-line dark:border-dark-line bg-white dark:bg-dark-raised text-ink dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors">
                        {t(st === 'sent' ? 'myInterviews.action.review' : 'myInterviews.action.open')}
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_forward</span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );

  const CARDS: { key: keyof typeof counts; filter: StatusFilter; icon: string; accent: string }[] = [
    { key: 'upcoming', filter: 'upcoming', icon: 'event_upcoming', accent: 'text-blue-600 bg-blue-50 dark:text-blue-300 dark:bg-blue-500/15' },
    { key: 'today', filter: 'upcoming', icon: 'today', accent: 'text-brand-accent bg-orange-50 dark:bg-brand-accent/15' },
    { key: 'due', filter: 'due', icon: 'pending_actions', accent: 'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15' },
    { key: 'sent', filter: 'sent', icon: 'task_alt', accent: 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-500/15' },
  ];

  const upcomingShown = upcoming.filter(keep);
  const pastShown = past.filter(keep);

  return (
    <AppLayout title={t('nav.myInterviews')} subtitle={t('myInterviews.subtitle')}>
      <div className="p-4 sm:p-8 max-w-[1400px] mx-auto space-y-6 min-h-full">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {CARDS.map((c) => {
            const active = view === 'list' && status === c.filter && c.key !== 'today';
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => setStatus(active ? 'all' : c.filter)}
                aria-pressed={active}
                className={`text-left p-4 rounded-xl border bg-white dark:bg-dark-surface transition-colors ${active ? 'border-ink dark:border-white/60' : 'border-line dark:border-dark-line hover:border-gray-300 dark:hover:border-white/20'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-muted">{t(`myInterviews.sum.${c.key}`)}</span>
                  <span aria-hidden="true" className={`size-8 rounded-lg flex items-center justify-center ${c.accent}`}>
                    <span className="material-symbols-outlined text-[18px]">{c.icon}</span>
                  </span>
                </div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-ink dark:text-white">{counts[c.key]}</div>
                <div className="mt-0.5 text-xs text-ink-muted">{t(`myInterviews.sum.${c.key}Hint`)}</div>
              </button>
            );
          })}
        </div>

        {view === 'list' ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <label className="relative flex-1 min-w-[220px] max-w-md">
                <span className="sr-only">{t('myInterviews.search')}</span>
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-ink-muted absolute left-3 top-1/2 -translate-y-1/2">search</span>
                <input
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t('myInterviews.search')}
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-line dark:border-dark-line bg-white dark:bg-dark-surface text-sm text-ink dark:text-white placeholder-placeholder focus:outline-none focus:ring-2 focus:ring-brand-accent/40 focus:border-brand-accent"
                />
              </label>
              <div role="group" aria-label={t('myInterviews.col.status')} className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-line dark:border-dark-line bg-white dark:bg-dark-surface">
                {(['all', 'upcoming', 'due', 'sent'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatus(f)}
                    aria-pressed={status === f}
                    className={`ui-seg-item h-8 px-3 rounded-md text-xs font-semibold transition-colors ${status === f ? 'bg-ink text-white dark:bg-white dark:text-gray-900' : 'text-ink-muted hover:text-ink dark:hover:text-white'}`}
                  >
                    {t(f === 'all' ? 'myInterviews.filter.all' : STATUS_META[f].label)}
                  </button>
                ))}
              </div>
              <select
                aria-label={t('myInterviews.col.format')}
                value={mode}
                onChange={(e) => setMode(e.target.value as typeof mode)}
                className="h-9 pl-3 pr-8 rounded-lg border border-line dark:border-dark-line bg-white dark:bg-dark-surface text-sm text-ink dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
              >
                <option value="all">{t('myInterviews.filter.allFormats')}</option>
                {(['online', 'onsite', 'phone'] as const).map((m) => (
                  <option key={m} value={m}>{t(`interview.mode.${m}`)}</option>
                ))}
              </select>
              {filtered && (
                <button type="button" onClick={clear} className="h-9 px-2 text-xs font-semibold text-ink-muted hover:text-ink dark:hover:text-white">
                  {t('myInterviews.clear')}
                </button>
              )}
              <div className="ml-auto">
                <ViewSwitch view="list" onChange={setView} />
              </div>
            </div>
            {table(t('myInterviews.upcoming'), upcomingShown, t('myInterviews.noneUpcoming'))}
            {table(t('myInterviews.past'), pastShown, t('myInterviews.nonePast'))}
          </>
        ) : (
          <InterviewCalendar
            rows={rows.map((r) => ({ ...r, tone: toneOf(r.iv) }))}
            mode={view}
            cursor={cursor}
            onCursor={(d) => setView(view, d)}
            onMode={(m, d) => setView(m, d)}
            onOpen={(r) => r.job && show({ appId: r.app.id, job: r.job, ivId: r.iv.id })}
          />
        )}
      </div>
      {open && (
        // The job's own columns and names, so "Move to" never offers stages this job does not run.
        <JobStageProvider job={open.job}>
          <ApplicationDrawer appId={open.appId} job={open.job} onClose={() => show(null)} onMove={move} focusInterviewId={open.ivId} />
        </JobStageProvider>
      )}
      {dialog}
    </AppLayout>
  );
}
