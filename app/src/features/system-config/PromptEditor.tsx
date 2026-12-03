import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { toast } from '../../components/Toast';
import type { Lang, Prompt } from '../../domain/types';
import { useLang, useT } from '../../i18n/i18n';
import { promptName } from './promptCopy';
import { useStore } from '../../store/store';
import { FIELD } from '../../components/ui';

const LABEL = 'block text-xs font-bold text-ink-muted uppercase tracking-wider mb-1';

/** Placeholders email templates can use; the composer and automatic emails fill them. */
const EMAIL_VARS = ['name', 'job', 'stage', 'time', 'oldTime', 'place', 'round', 'nextStep', 'salary', 'startDate', 'validUntil', 'portalLink'];

/**
 * Edits a prompt or email template; the text is saved, never executed. Email templates have a Vietnamese and an
 * English version (tabs), each with its own subject; subjects take the same {{placeholders}} as the body.
 */
export function PromptEditor({ prompt, onClose }: { prompt: Prompt; onClose: () => void }) {
  const t = useT();
  const [uiLang] = useLang();
  const isEmail = prompt.id.startsWith('email-');
  const [description, setDescription] = useState(prompt.description);
  const [text, setText] = useState(prompt.text);
  const [subjectVi, setSubjectVi] = useState(prompt.subjectVi ?? '');
  const [subject, setSubject] = useState(prompt.subject ?? prompt.name);
  const [textVi, setTextVi] = useState(prompt.textVi ?? '');
  const [tab, setTab] = useState<Lang>('vi');

  const save = () => {
    useStore.getState().updatePrompt(prompt.id, {
      description: description.trim(),
      text,
      ...(isEmail ? { subject: subject.trim() || prompt.name, subjectVi: subjectVi.trim(), textVi } : {}),
    });
    toast(t(isEmail ? 'systemConfig.savedEmail' : 'systemConfig.saved'));
    onClose();
  };

  const vi = isEmail && tab === 'vi';

  return (
    <Modal
      open
      title={t('systemConfig.edit', { name: promptName(prompt, uiLang) })}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-ink">{t('common.cancel')}</button>
          <button onClick={save} className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-lg font-semibold text-sm transition-colors">{t('systemConfig.save')}</button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={LABEL} htmlFor="prompt-description">{t('systemConfig.col.description')}</label>
          <input id="prompt-description" className={FIELD} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {isEmail && (
          <div role="tablist" aria-label={t('email.lang')} className="flex gap-1 border-b border-line dark:border-dark-raised">
            {(['vi', 'en'] as const).map((l) => (
              <button
                key={l}
                role="tab"
                type="button"
                aria-selected={tab === l}
                onClick={() => setTab(l)}
                className={`px-3 py-2 -mb-px text-sm font-semibold border-b-2 transition-colors ${tab === l ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink dark:hover:text-white'}`}
              >
                {t(`email.lang.${l}`)}
              </button>
            ))}
          </div>
        )}
        {isEmail && (
          <div>
            <label className={LABEL} htmlFor="prompt-subject">{t('email.subject')}</label>
            {vi ? (
              <input id="prompt-subject" className={FIELD} value={subjectVi} placeholder={prompt.name} onChange={(e) => setSubjectVi(e.target.value)} />
            ) : (
              <input id="prompt-subject" className={FIELD} value={subject} placeholder={prompt.name} onChange={(e) => setSubject(e.target.value)} />
            )}
          </div>
        )}
        <div>
          <label className={LABEL} htmlFor="prompt-text">{t('systemConfig.field.text')}</label>
          {vi ? (
            <textarea id="prompt-text" rows={10} className={`${FIELD} font-mono`} value={textVi} onChange={(e) => setTextVi(e.target.value)} />
          ) : (
            <textarea id="prompt-text" rows={10} className={`${FIELD} font-mono`} value={text} onChange={(e) => setText(e.target.value)} />
          )}
        </div>
        {isEmail && (
          <p className="text-xs text-ink-muted">
            {t('systemConfig.emailVars')} {EMAIL_VARS.map((v) => `{{${v}}}`).join(' ')}
          </p>
        )}
      </div>
    </Modal>
  );
}
