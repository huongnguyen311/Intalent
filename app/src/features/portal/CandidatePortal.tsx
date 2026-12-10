import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { candidateLeft } from '../../domain/pipelineConfig';
import { Link, Navigate } from 'react-router-dom';
import { interviewTime, nextInterview } from '../../domain/hiring';
import { jobsForCandidate } from '../../domain/jobsForYou';
import { UPLOAD_LIMITS, validateFiles } from '../../domain/parseCv';
import { normalizeRole } from '../../domain/permissions';
import type { Application, Candidate, SuggestField } from '../../domain/types';
import { useLang, useT } from '../../i18n/i18n';
import { useMe } from '../../store/session';
import { useStore } from '../../store/store';
import { OfferResponse } from './OfferResponse';
import { useEmployerName } from '../careers/branding';
import { formatDate } from '../../i18n/dates';

const INPUT = 'w-full h-11 px-4 rounded-lg bg-background-light ring-1 ring-gray-200 focus:ring-2 focus:ring-primary outline-none text-sm';
const CV_LIMITS = { ...UPLOAD_LIMITS, extensions: ['pdf', 'docx'] };
const LEVELS = ['Intern', 'Fresher', 'Junior', 'Middle', 'Senior', 'Lead', 'Manager'];

function Card({ title, hint, icon, children }: { title: string; hint?: string; icon?: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-line p-5 sm:p-6 shadow-sm">
      <div className="flex items-start gap-3">
        {icon && (
          <span aria-hidden="true" className="size-9 shrink-0 rounded-xl bg-orange-50 text-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[20px]">{icon}</span>
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-9">{title}</h2>
          {hint && <p className="text-xs text-ink-muted -mt-1">{hint}</p>}
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function initials(name: string): string {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return ((p.length > 1 ? p[0][0] + p[p.length - 1][0] : p[0]?.slice(0, 2)) ?? '?').toUpperCase();
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="rounded-xl bg-white/[0.06] ring-1 ring-white/10 px-4 py-3 min-w-[6.5rem]">
      <p className="text-2xl font-bold leading-none">{n}</p>
      <p className="text-xs text-white/60 mt-1.5">{label}</p>
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wide">{label}</label>
      {children}
    </div>
  );
}

/** Candidate self-service: contact details and CV apply at once; seniority, English and skills go to HR for approval. */
/**
 * What a candidate sees of their applications: the ones they applied for, plus any HR has put in front of them
 * (an interview or a sent offer). A pipeline HR merely added them to stays internal.
 */
function candidateCanSee(a: Application): boolean {
  return a.via === 'careers' || a.via === 'campaign' || (a.interviews?.length ?? 0) > 0 || (!!a.offer && a.offer.status !== 'draft');
}

export function CandidatePortal() {
  const user = useMe();
  const candidate = useStore((s) => s.candidates.find((c) => c.id === user.candidateId));
  if (normalizeRole(user.role) !== 'Candidate' || !candidate) return <Navigate to="/careers/login" replace />;
  return <Portal candidate={candidate} userId={user.id} />;
}

function Portal({ candidate: c, userId }: { candidate: Candidate; userId: string }) {
  const t = useT('careers');
  const employer = useEmployerName();
  const [lang] = useLang('careers');
  const taxonomy = useStore((s) => s.taxonomy);
  const applications = useStore((s) => s.applications);
  const jobs = useStore((s) => s.jobs);
  const jds = useStore((s) => s.jds);
  const forYou = useMemo(() => jobsForCandidate(c, { jobs, jds, taxonomy, applications }), [c, jobs, jds, taxonomy, applications]);
  const [flash, setFlash] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const say = (kind: 'ok' | 'err', text: string) => setFlash({ kind, text });

  // Contact: applies immediately.
  const [contact, setContact] = useState({ email: c.email, phone: c.phone, linkedin: c.linkedin ?? '', location: c.location ?? '' });
  useEffect(() => setContact({ email: c.email, phone: c.phone, linkedin: c.linkedin ?? '', location: c.location ?? '' }), [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveContact = () => {
    const r = useStore.getState().selfUpdate(c.id, contact, userId);
    if (r.ok) return say('ok', t('portal.saved'));
    say('err', t(r.reason === 'duplicate' ? 'portal.err.duplicate' : 'portal.err.contact'));
  };
  const setOpen = (v: boolean) => {
    useStore.getState().selfUpdate(c.id, { openToWork: v }, userId);
    say('ok', t(v ? 'portal.openOn' : 'portal.openOff'));
  };

  // CV: a new version, kept alongside the old ones.
  const upload = (file: File | undefined) => {
    if (!file) return;
    const { accepted } = validateFiles([file], CV_LIMITS);
    if (!accepted.length) return say('err', t('careers.apply.err.type'));
    useStore.getState().uploadCvVersion(c.id, file.name, userId);
    say('ok', t('portal.cv.uploaded', { file: file.name }));
  };

  // Standardised fields: proposals for HR.
  const pending = (f: SuggestField) => c.suggestions?.find((s) => s.field === f);
  const initial = () => ({
    seniority: String(pending('seniority')?.value ?? c.seniority),
    english: String(pending('english')?.value ?? c.english),
    skills: ((pending('skills')?.value as string[] | undefined) ?? c.skills).join(', '),
  });
  const [proposal, setProposal] = useState(initial);
  useEffect(() => setProposal(initial()), [c.id, c.suggestions]); // eslint-disable-line react-hooks/exhaustive-deps
  const englishOptions = useMemo(() => taxonomy.filter((x) => x.kind === 'english' && x.active).map((x) => x.label), [taxonomy]);
  const levels = LEVELS.includes(proposal.seniority) || !proposal.seniority ? LEVELS : [...LEVELS, proposal.seniority];
  const english = englishOptions.includes(proposal.english) || !proposal.english ? englishOptions : [...englishOptions, proposal.english];
  const propose = () => {
    const { suggestChange } = useStore.getState();
    suggestChange(c.id, 'seniority', proposal.seniority);
    suggestChange(c.id, 'english', proposal.english);
    suggestChange(c.id, 'skills', proposal.skills.split(','));
    say('ok', t('portal.proposed'));
  };

  const mine = applications
    .filter((a) => a.candidateId === c.id && candidateCanSee(a))
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  const fmt = (iso: string) => formatDate(iso, lang);
  const versions = [...(c.cvVersions ?? [])].reverse();

  // Profile strength: a nudge, not a gate.
  const checks: [boolean, 'portal.complete.cv' | 'portal.complete.phone' | 'portal.complete.linkedin' | 'portal.complete.skills' | 'portal.complete.english'][] = [
    [versions.length > 0, 'portal.complete.cv'],
    [!!c.phone, 'portal.complete.phone'],
    [!!c.linkedin, 'portal.complete.linkedin'],
    [c.skills.length > 0, 'portal.complete.skills'],
    [!!c.english, 'portal.complete.english'],
  ];
  const pct = Math.round((checks.filter(([ok]) => ok).length / checks.length) * 100);
  const missing = checks.filter(([ok]) => !ok).map(([, k]) => t(k));
  const interviews = mine.filter((a) => nextInterview(a)).length;
  const offers = mine.filter((a) => a.offer && a.offer.status !== 'draft').length;

  return (
    <div className="space-y-6" data-testid="candidate-portal">
      <section className="careers-dark text-white rounded-3xl p-6 sm:p-8 ring-1 ring-white/10 overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4 sm:gap-5 min-w-0">
            <span aria-hidden="true" className="careers-gradient size-16 sm:size-20 rounded-2xl shrink-0 flex items-center justify-center text-2xl sm:text-3xl font-bold shadow-lg shadow-orange-950/40">
              {initials(c.name)}
            </span>
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight truncate">{t('portal.hello', { name: c.name })}</h1>
              <p className="text-sm text-white/65 mt-1 max-w-xl">{t('portal.subtitle', { company: employer })}</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 shrink-0">
            <Stat n={mine.length} label={t('portal.stat.apps')} />
            <Stat n={interviews} label={t('portal.stat.interviews')} />
            <Stat n={offers} label={t('portal.stat.offers')} />
          </div>
        </div>
        <div className="mt-6 pt-5 border-t border-white/10" data-testid="profile-strength">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold">{t('portal.complete.title')}</span>
            <span className="font-bold text-amber-300">{pct}%</span>
          </div>
          <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('portal.complete.title')} className="mt-2 h-2 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full rounded-full careers-gradient transition-[width]" style={{ width: `${pct}%` }}></div>
          </div>
          <p className="text-xs text-white/60 mt-2">{missing.length ? t('portal.complete.missing', { items: missing.join(', ') }) : t('portal.complete.done')}</p>
        </div>
      </section>

      {flash && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm font-medium ${flash.kind === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{flash.text}</p>
      )}

      <div className="grid lg:grid-cols-2 gap-6 items-start">
      <div className="space-y-6 min-w-0">
      <section
        data-testid="open-to-work"
        className={`rounded-2xl p-5 sm:p-6 shadow-sm ring-2 ${c.openToWork === undefined ? 'bg-orange-50 ring-primary' : 'bg-white ring-transparent border border-line'}`}
      >
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="size-9 shrink-0 rounded-xl bg-white text-primary flex items-center justify-center ring-1 ring-orange-100">
            <span className="material-symbols-outlined text-[20px]">travel_explore</span>
          </span>
          <div className="min-w-0">
            <h2 id="otw-q" className="text-base font-bold leading-9">{t('portal.open.question')}</h2>
            <p className="text-xs text-ink-muted -mt-1">{t('portal.open.hint')}</p>
          </div>
        </div>
        <div role="radiogroup" aria-labelledby="otw-q" className="mt-4 grid grid-cols-2 gap-3">
          {([true, false] as const).map((v) => {
            const on = c.openToWork === v;
            return (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => { if (!on) setOpen(v); }}
                className={`h-12 rounded-xl text-sm font-bold flex items-center justify-center gap-2 ring-1 transition-colors ${on ? (v ? 'bg-emerald-50 text-emerald-700 ring-emerald-400' : 'bg-stone-100 text-stone-700 ring-stone-400') : 'bg-white text-ink-muted ring-gray-200 hover:bg-stone-50'}`}
              >
                <span className="material-symbols-outlined text-[18px]">{on ? 'radio_button_checked' : 'radio_button_unchecked'}</span>
                {t(v ? 'portal.open.yes' : 'portal.open.no')}
              </button>
            );
          })}
        </div>
      </section>

      <Card title={t('portal.apps.title')} icon="work_history">
        {mine.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('portal.apps.none')} <Link to="/careers" className="font-bold text-primary hover:underline">{t('careers.applied.browse')}</Link></p>
        ) : (
          <ul className="divide-y divide-line">
            {mine.map((a) => {
              const job = jobs.find((j) => j.id === a.jobId);
              const iv = nextInterview(a);
              const offer = a.offer && a.offer.status !== 'draft' ? a.offer : undefined;
              return (
                <li key={a.id} className="py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{job?.title ?? a.jobId}</p>
                      <p className="text-xs text-ink-muted">{t('careers.status.appliedOn', { date: fmt(a.addedAt) })}</p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-primary/10 text-primary-ink text-xs font-bold shrink-0">{t(`careers.stage.${a.stage === 'rejected' && candidateLeft(a.rejectedCode) ? 'withdrawn' : a.stage}`)}</span>
                  </div>
                  {iv && (
                    <p className="mt-2 text-sm rounded-lg bg-violet-50 text-violet-700 px-3 py-2">
                      {t('portal.apps.interview', { round: iv.round, time: interviewTime(iv.at, lang) })}{iv.place ? ` · ${iv.place}` : ''}
                    </p>
                  )}
                  {offer && <OfferResponse app={a} offer={offer} userId={userId} onDone={(ok, text) => say(ok ? 'ok' : 'err', text)} />}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title={t('portal.jobs.title')} hint={t('portal.jobs.hint')} icon="auto_awesome">
        {forYou.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('portal.jobs.none')} <Link to="/careers" className="font-bold text-primary hover:underline">{t('careers.applied.browse')}</Link></p>
        ) : (
          <ul className="divide-y divide-line" data-testid="jobs-for-you">
            {forYou.map(({ job, score }) => (
              <li key={job.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{job.title}</p>
                  <p className="text-xs text-ink-muted truncate">{[job.department, job.location].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">{t('portal.jobs.match', { n: score })}</span>
                  <Link to={`/careers/${job.id}`} className="text-sm font-bold text-primary hover:underline">{t('portal.jobs.apply')}</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      </div>
      <div className="space-y-6 min-w-0">
      <Card title={t('portal.cv.title')} hint={t('portal.instant')} icon="description">
        <label className="inline-flex items-center gap-2 h-11 px-5 rounded-full bg-primary text-white font-bold text-sm cursor-pointer">
          <span className="material-symbols-outlined text-[18px]">upload_file</span>{t('portal.cv.upload')}
          <input type="file" accept=".pdf,.docx" className="sr-only" aria-label={t('portal.cv.upload')} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {versions.length > 0 && (
          <ul className="mt-4 space-y-2">
            {versions.map((v, i) => (
              <li key={v.id} className="flex items-center gap-3 rounded-lg bg-background-light px-3 py-2 text-sm">
                <span className="material-symbols-outlined text-[18px] text-red-500">picture_as_pdf</span>
                <span className="flex-1 min-w-0 truncate">{v.fileName}</span>
                {i === 0 && <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-2xs font-bold">{t('portal.cv.latest')}</span>}
                <span className="text-xs text-ink-muted">{fmt(v.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t('portal.contact.title')} hint={t('portal.instant')} icon="contact_mail">
        <div className="grid gap-4">
          <Field id="pt-email" label={t('careers.apply.email')}>
            <input id="pt-email" type="email" className={INPUT} value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
          </Field>
          <Field id="pt-phone" label={t('careers.apply.phone')}>
            <input id="pt-phone" type="tel" className={INPUT} value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
          </Field>
          <Field id="pt-linkedin" label={t('careers.apply.linkedin')}>
            <input id="pt-linkedin" type="url" className={INPUT} value={contact.linkedin} onChange={(e) => setContact({ ...contact, linkedin: e.target.value })} />
          </Field>
          <Field id="pt-city" label={t('portal.contact.city')}>
            <input id="pt-city" className={INPUT} value={contact.location} onChange={(e) => setContact({ ...contact, location: e.target.value })} />
          </Field>
        </div>
        <button onClick={saveContact} className="mt-5 h-11 px-6 rounded-full bg-primary text-white font-bold text-sm">{t('portal.save')}</button>
      </Card>

      <Card title={t('portal.pro.title')} icon="verified_user">
        <p className="mb-4 rounded-lg bg-amber-50 text-amber-800 ring-1 ring-amber-200 px-3 py-2 text-xs flex items-start gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-[16px] mt-px">info</span>{t('portal.pro.hint', { company: employer })}
        </p>
        <div className="grid grid-cols-2 gap-4">
          <Field id="pt-seniority" label={t('portal.pro.seniority')}>
            <select id="pt-seniority" className={INPUT} value={proposal.seniority} onChange={(e) => setProposal({ ...proposal, seniority: e.target.value })}>
              <option value=""></option>
              {levels.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            {pending('seniority') && <Pending />}
          </Field>
          <Field id="pt-english" label={t('portal.pro.english')}>
            <select id="pt-english" className={INPUT} value={proposal.english} onChange={(e) => setProposal({ ...proposal, english: e.target.value })}>
              <option value=""></option>
              {english.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            {pending('english') && <Pending />}
          </Field>
          <div className="col-span-2">
            <Field id="pt-skills" label={t('portal.pro.skills')}>
              <input id="pt-skills" className={INPUT} value={proposal.skills} onChange={(e) => setProposal({ ...proposal, skills: e.target.value })} />
              {pending('skills') && <Pending />}
            </Field>
          </div>
        </div>
        <button onClick={propose} className="mt-5 h-11 px-6 rounded-full border border-primary text-primary font-bold text-sm hover:bg-primary/5">{t('portal.pro.submit')}</button>
      </Card>
      </div>
      </div>
    </div>
  );
}

function Pending() {
  const t = useT('careers');
  return (
    <p className="text-xs font-semibold text-amber-700 flex items-center gap-1">
      <span className="material-symbols-outlined text-[14px]">hourglass_top</span>{t('portal.pending')}
    </p>
  );
}
