import { useState } from 'react';
import { Pagination } from '../../components/Pagination';
import type { Prompt } from '../../domain/types';
import { promptDescription, promptName } from './promptCopy';
import { useLang, useT, type TKey } from '../../i18n/i18n';
import { PromptEditor } from './PromptEditor';
import { formatDateTime } from '../../i18n/dates';

const PAGE_SIZE = 10;
const TH = 'px-6 py-4 text-xs font-bold text-ink-muted uppercase tracking-wider border-b border-line dark:border-dark-raised  ';

/** "3/24/2026, 3:30:21 PM" in English, "15:30:21 24/3/2026" in Vietnamese. */
const stamp = (iso: string, lang: 'en' | 'vi') => formatDateTime(iso, lang);

function PenIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-pen" aria-hidden="true">
      <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"></path>
    </svg>
  );
}

/** One editable list (system prompts or email templates) with its heading. */
export function PromptsTable({ items, title, desc, noun }: { items: Prompt[]; title: TKey; desc: TKey; noun: string }) {
  const t = useT();
  const [lang] = useLang();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Prompt | null>(null);
  const rows = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="ty-section text-lg font-semibold text-gray-900 dark:text-white">{t(title)}</h2>
          <p className="text-sm text-gray-500">{t(desc)}</p>
        </div>
      </div>
      <div className="bg-white dark:bg-dark-surface rounded-xl border border-line dark:border-dark-raised shadow-sm flex flex-col ">
        <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-274px)] custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="bg-background-light dark:bg-dark-surface sticky top-0 z-10">
              <tr>
                {(['systemConfig.col.key', 'systemConfig.col.description', 'systemConfig.col.updated', 'systemConfig.col.actions'] as const).map((k) => (
                  <th key={k} className={TH}><div className="flex items-center gap-1">{t(k)}</div></th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline dark:divide-dark-raised">
              {rows.map((p) => {
                const isEmail = p.id.startsWith('email-');
                // Built-ins (email templates, AI prompts, job content) read in the UI language until someone renames them.
                const name = promptName(p, lang);
                const editLabel = t(isEmail ? 'systemConfig.editEmailTitle' : 'systemConfig.editTitle');
                return (
                <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-white/5 transition-colors group ">
                  <td className="px-6 py-4 whitespace-nowrap "><span className="font-medium">{name}</span></td>
                  <td className="px-6 py-4 whitespace-nowrap "><span className="text-gray-600 dark:text-gray-400">{promptDescription(p, lang)}</span></td>
                  <td className="px-6 py-4 whitespace-nowrap "><span>{stamp(p.updatedAt, lang)}</span></td>
                  <td className="px-6 py-4 whitespace-nowrap ">
                    <button onClick={() => setEditing(p)} className="p-2 text-primary hover:bg-primary/10 rounded-full transition-colors" title={editLabel} aria-label={`${editLabel}: ${name}`}>
                      <PenIcon />
                    </button>
                  </td>
                </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={4} className="px-6 py-10 text-center text-sm text-ink-muted">{t('systemConfig.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={PAGE_SIZE} total={items.length} noun={noun} onPage={setPage} />
      </div>
      {editing && <PromptEditor key={editing.id} prompt={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
