import { useState } from 'react';
import { BTN_SMALL, FIELD } from '../../components/ui';
import { brandReport, isValidHex, normalizeHex } from '../../domain/brandColor';
import {
  BANNER_MAX_BYTES, DEFAULT_BRAND_COLOR, DEFAULT_CAREERS_BANNER, imageUploadError, IMAGE_TYPES, LOGO_MAX_BYTES,
  type CareersBranding,
} from '../../domain/company';
import type { Lang } from '../../domain/types';
import { translate, useT, type TKey } from '../../i18n/i18n';
import { brandScope, CareersLogo } from '../careers/branding';
import '../careers/careers.css';

const LABEL = 'text-xs font-semibold text-ink-muted';
const HINT = 'text-xs text-ink-muted';
const ERR = 'text-xs text-red-600';
const LANGS: Lang[] = ['vi', 'en'];

export type CareersErrors = { displayName?: boolean; color?: boolean };

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

/** Logo / banner picker: preview, upload (type + size checked), remove. */
function ImagePicker({ label, hint, value, fallback, maxBytes, sizeErr, onChange, testId, wide }: {
  label: string; hint: string; value?: string; fallback: React.ReactNode; maxBytes: number; sizeErr: TKey;
  onChange: (v: string | undefined) => void; testId: string; wide?: boolean;
}) {
  const t = useT();
  const [err, setErr] = useState<TKey | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    const why = imageUploadError(file, maxBytes);
    setErr(why === 'type' ? 'company.careers.err.type' : why === 'size' ? sizeErr : null);
    if (!why) onChange(await readAsDataUrl(file));
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className={LABEL}>{label}</span>
      <div className="flex items-center gap-3">
        <div className={`${wide ? 'w-28 aspect-[3/2]' : 'size-14'} shrink-0 rounded-xl border border-line dark:border-dark-line bg-stone-50 dark:bg-dark-raised overflow-hidden grid place-items-center`}>
          {value ? <img src={value} alt="" className={`w-full h-full ${wide ? 'object-cover' : 'object-contain p-1'}`} /> : fallback}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className={`${BTN_SMALL} cursor-pointer`}>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">upload</span>
            {t(value ? 'company.careers.replace' : 'company.careers.upload')}
            <input
              type="file"
              accept={IMAGE_TYPES.join(',')}
              aria-label={label}
              data-testid={testId}
              className="sr-only"
              onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }}
            />
          </label>
          {value && (
            <button type="button" className={BTN_SMALL} onClick={() => { onChange(undefined); setErr(null); }} aria-label={`${t('company.careers.remove')} ${label}`}>
              {t('company.careers.remove')}
            </button>
          )}
        </div>
      </div>
      <span className={HINT}>{hint}</span>
      {err && <span role="alert" className={ERR}>{t(err)}</span>}
    </div>
  );
}

/** Mini careers header + hero rendered with the form values (scoped brand colour, like the real site). */
function CareersPreview({ value, logoText, lang }: { value: CareersBranding; logoText: string; lang: Lang }) {
  const t = useT();
  const tl = (k: TKey, vars?: Record<string, string>) => translate(lang, k, vars);
  const color = isValidHex(value.brandColor) ? value.brandColor : DEFAULT_BRAND_COLOR;
  return (
    <div className="flex flex-col gap-2">
      <span className={LABEL}>{t('company.careers.preview')}</span>
      <div data-testid="careers-preview" {...brandScope(color)} className="rounded-xl overflow-hidden ring-1 ring-line dark:ring-dark-line bg-[#fbf8f5] text-ink">
        <div className="bg-[#111111] text-white h-11 px-3 flex items-center gap-2">
          <CareersLogo careers={value} logoText={logoText} size="h-6" />
          <span className="text-sm font-bold truncate">{tl('careers.brandOf', { company: value.displayName.trim() || '…' })}</span>
          <span className="ml-auto text-[10px] font-bold uppercase rounded-full ring-1 ring-white/20 px-2 py-0.5">{lang}</span>
        </div>
        <div className="p-4 grid grid-cols-[1fr_9rem] gap-3 items-center">
          <div className="min-w-0">
            <p className="text-base font-bold leading-snug text-stone-900 line-clamp-3">{value.headline[lang].trim() || tl('careers.hero.title2')}</p>
            <p className="mt-1.5 text-[11px] text-stone-600 line-clamp-3">{value.subtitle[lang].trim() || tl('careers.hero.subtitle2')}</p>
            <span className="mt-3 inline-flex items-center h-7 px-3 rounded-full bg-primary text-white text-[11px] font-bold">{tl('careers.job.apply')}</span>
            <span className="ml-2 text-[11px] font-semibold text-primary-ink">{tl('careers.nav.jobs')}</span>
          </div>
          <img src={value.bannerDataUrl || DEFAULT_CAREERS_BANNER} alt="" className="w-full aspect-[967/639] object-cover rounded-lg" />
        </div>
      </div>
    </div>
  );
}

/** Company settings > Careers page: name, logo, colour, banner and hero copy for the public careers site. */
export function CareersBrandingSection({ value, onChange, logoText, errors, onReset }: {
  value: CareersBranding; onChange: (v: CareersBranding) => void; logoText: string; errors: CareersErrors; onReset: () => void;
}) {
  const t = useT();
  const [lang, setLang] = useState<Lang>('vi');
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const set = <K extends keyof CareersBranding>(k: K, v: CareersBranding[K]) => onChange({ ...value, [k]: v });
  const setCopy = (k: 'headline' | 'subtitle', v: string) => set(k, { ...value[k], [lang]: v });
  const report = brandReport(value.brandColor);
  const hexShown = hexDraft ?? value.brandColor;
  const letters = (
    <span className="size-10 rounded-lg careers-gradient text-white text-sm font-bold grid place-items-center" {...brandScope(isValidHex(value.brandColor) ? value.brandColor : DEFAULT_BRAND_COLOR)}>
      {logoText || '?'}
    </span>
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-6 pt-2 border-t border-line dark:border-dark-line">
      <div className="space-y-5 pt-4">
        <div className="flex items-start justify-between gap-4">
          <p className={HINT}>{t('company.careers.hint')}</p>
          <button type="button" onClick={onReset} className={`${BTN_SMALL} shrink-0`}>
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">restart_alt</span>
            {t('company.careers.reset')}
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span className={LABEL}>{t('company.careers.displayName')}</span>
            <input className={FIELD} maxLength={40} value={value.displayName} onChange={(e) => set('displayName', e.target.value)} aria-invalid={errors.displayName} />
          </label>
          <span className={HINT}>{t('company.careers.displayNameHint', { name: value.displayName.trim() || '…' })}</span>
          {errors.displayName && <span className={ERR}>{t('company.careers.err.displayName')}</span>}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className={LABEL} id="careers-color-label">{t('company.careers.color')}</span>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-labelledby="careers-color-label"
              value={normalizeHex(value.brandColor) ?? DEFAULT_BRAND_COLOR}
              onChange={(e) => { setHexDraft(null); set('brandColor', e.target.value); }}
              className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border border-line dark:border-dark-line bg-white p-0.5"
            />
            <input
              className={`${FIELD} max-w-[9rem] font-mono`}
              aria-label={t('company.careers.colorHex')}
              value={hexShown}
              maxLength={7}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const v = raw.startsWith('#') ? raw : `#${raw}`;
                setHexDraft(v);
                if (isValidHex(v)) set('brandColor', normalizeHex(v)!);
              }}
              onBlur={() => setHexDraft(null)}
              aria-invalid={errors.color || (hexDraft !== null && !isValidHex(hexDraft))}
            />
            {value.brandColor !== DEFAULT_BRAND_COLOR && (
              <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => { setHexDraft(null); set('brandColor', DEFAULT_BRAND_COLOR); }}>
                {DEFAULT_BRAND_COLOR}
              </button>
            )}
          </div>
          <span className={HINT}>{t('company.careers.colorHint')}</span>
          {(errors.color || (hexDraft !== null && !isValidHex(hexDraft))) && <span className={ERR}>{t('company.careers.err.color')}</span>}
          {report && (
            report.buttonText < 4.5 ? (
              <span role="status" data-testid="careers-contrast" className="text-xs text-amber-700">{t('company.careers.contrastLow', { ratio: report.buttonText.toFixed(1) })}</span>
            ) : (
              <span data-testid="careers-contrast" className={HINT}>
                {t('company.careers.contrastOk', { tone: t(report.textOn === 'light' ? 'company.careers.toneLight' : 'company.careers.toneDark'), ratio: report.buttonText.toFixed(1) })}
              </span>
            )
          )}
          {report && report.onWhite < 4.5 && (
            <span role="status" data-testid="careers-link-contrast" className="text-xs text-amber-700">{t('company.careers.linkLow', { ratio: report.onWhite.toFixed(1) })}</span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <ImagePicker
            label={t('company.careers.logo')}
            hint={t('company.careers.logoHint')}
            value={value.logoDataUrl}
            fallback={letters}
            maxBytes={LOGO_MAX_BYTES}
            sizeErr="company.careers.err.logoSize"
            onChange={(v) => set('logoDataUrl', v)}
            testId="careers-logo-input"
          />
          <ImagePicker
            label={t('company.careers.banner')}
            hint={t('company.careers.bannerHint')}
            value={value.bannerDataUrl}
            fallback={<img src={DEFAULT_CAREERS_BANNER} alt={t('company.careers.defaultImage')} className="w-full h-full object-cover" />}
            maxBytes={BANNER_MAX_BYTES}
            sizeErr="company.careers.err.bannerSize"
            onChange={(v) => set('bannerDataUrl', v)}
            testId="careers-banner-input"
            wide
          />
        </div>

        <div className="flex flex-col gap-3">
          <div role="group" aria-label={t('company.careers.lang')} className="inline-flex self-start rounded-full ring-1 ring-line dark:ring-dark-line p-0.5 text-xs font-bold">
            {LANGS.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
                className={`px-3 py-1 rounded-full uppercase ${lang === l ? 'bg-primary text-white' : 'text-ink-muted hover:text-ink dark:hover:text-white'}`}
              >
                {l}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1">
            <span className={LABEL}>{t('company.careers.headline')} ({lang.toUpperCase()})</span>
            <input className={FIELD} maxLength={120} value={value.headline[lang]} placeholder={translate(lang, 'careers.hero.title2')} onChange={(e) => setCopy('headline', e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL}>{t('company.careers.subtitle')} ({lang.toUpperCase()})</span>
            <textarea className={`${FIELD} min-h-[72px]`} maxLength={280} value={value.subtitle[lang]} placeholder={translate(lang, 'careers.hero.subtitle2')} onChange={(e) => setCopy('subtitle', e.target.value)} />
          </label>
          <span className={HINT}>{t('company.careers.copyHint')}</span>
        </div>
      </div>

      <div className="xl:pt-4 xl:sticky xl:top-4 self-start">
        <CareersPreview value={value} logoText={logoText} lang={lang} />
      </div>
    </div>
  );
}
