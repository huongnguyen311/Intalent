import type { Prompt, Lang } from '../../domain/types';
import { templateDescription, templateName } from '../../domain/hiring';
import type { TKey } from '../../i18n/en';
import { translate } from '../../i18n/translate';

/** Built-in AI prompts and job-content defaults whose name/description have UI translations (keyed by prompt id). */
const BUILTIN = new Set([
  'prompt-candidate-evaluation',
  'prompt-jd-matching',
  'prompt-jd-generation',
  'prompt-cv-extraction-batch',
  'content-why-love',
  'content-additional-info',
]);

/**
 * A built-in's stored text in the UI language: translated only while it still matches the English default, so a
 * renamed or re-described entry shows exactly as the user typed it. Custom entries and English are returned as stored.
 */
function builtin(id: string, field: 'name' | 'desc', stored: string, lang: Lang): string {
  if (lang === 'en' || !BUILTIN.has(id)) return stored;
  const key = `systemConfig.builtin.${id}.${field}` as TKey;
  return stored === translate('en', key) ? translate(lang, key) : stored;
}

/** Display name of a prompt, email template or job-content default in the UI language. */
export function promptName(p: Pick<Prompt, 'id' | 'name'>, lang: Lang): string {
  return p.id.startsWith('email-') ? templateName(p, lang) : builtin(p.id, 'name', p.name, lang);
}

/** Description of a prompt, email template or job-content default in the UI language. */
export function promptDescription(p: Pick<Prompt, 'id' | 'description'>, lang: Lang): string {
  return p.id.startsWith('email-') ? templateDescription(p, lang) : builtin(p.id, 'desc', p.description, lang);
}
