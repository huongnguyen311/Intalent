import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '../../components/AppLayout';
import { toast } from '../../components/Toast';
import { userName } from '../../domain/users';
import { useShowNew } from '../../hooks';
import { useT } from '../../i18n/i18n';
import { me } from '../../store/session';
import { useStore } from '../../store/store';
import { IntakeModal } from '../intake/IntakeModal';
import { formatDate } from '../../i18n/dates';

const TH = 'px-6 py-4 text-xs font-bold text-ink-muted uppercase tracking-wider border-b border-line dark:border-dark-raised';
const TD = 'px-6 py-4 text-sm text-ink dark:text-white';

type PanelProps = {
  /** When set, the parent owns the Add Note button and modal (the legacy full page). */
  addOpen?: boolean;
  onAddClose?: () => void;
};

export function NotesPanel({ addOpen: ctrlOpen, onAddClose }: PanelProps) {
  const t = useT();
  const notes = useStore((s) => s.notes);
  const users = useStore((s) => s.users);
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = ctrlOpen !== undefined;
  const addOpen = controlled ? ctrlOpen : ownOpen;
  const closeAdd = () => (controlled ? onAddClose?.() : setOwnOpen(false));

  const convert = (id: string) => {
    const { created } = useStore.getState().convertNote(id, me());
    toast(t(created ? 'intake.toast.created' : 'intake.toast.merged'), created ? 'success' : 'info');
  };

  const sorted = [...notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <>
      {!controlled && (
        <div className="flex justify-end bg-background-light dark:bg-dark-canvas px-4 md:px-6 pt-4">
          <button
            onClick={() => setOwnOpen(true)}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-primary hover:bg-primary-hover text-white rounded-lg shadow-sm transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">add</span>
            {t('notes.add')}
          </button>
        </div>
      )}
      <div className="bg-background-light dark:bg-dark-canvas p-4 md:p-6">
        <div className="bg-white dark:bg-dark-surface rounded-xl border border-line dark:border-dark-raised shadow-sm overflow-hidden">
          {sorted.length === 0 ? (
            <div className="py-16 text-center text-ink-muted">
              <span className="material-symbols-outlined text-[40px]">sticky_note_2</span>
              <p className="mt-2 text-sm">{t('notes.empty')}</p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-background-light dark:bg-dark-surface">
                <tr>
                  <th className={TH}>{t('notes.col.name')}</th>
                  <th className={TH}>{t('notes.col.contact')}</th>
                  <th className={TH}>{t('notes.col.note')}</th>
                  <th className={TH}>{t('notes.col.addedBy')}</th>
                  <th className={TH}>{t('notes.col.added')}</th>
                  <th className={`${TH} text-center`}>{t('notes.col.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline dark:divide-dark-raised">
                {sorted.map((n) => (
                  <tr key={n.id} className="hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                    <td className={`${TD} font-bold whitespace-nowrap`}>{n.name}</td>
                    <td className={`${TD} whitespace-nowrap`}>{n.contact}</td>
                    <td className={`${TD} text-ink-muted max-w-[320px]`}>{n.text}</td>
                    <td className={`${TD} whitespace-nowrap`}>{userName(users, n.createdBy)}</td>
                    <td className={`${TD} whitespace-nowrap text-ink-muted`}>{formatDate(n.createdAt)}</td>
                    <td className={`${TD} whitespace-nowrap text-center`}>
                      {n.convertedToCandidateId ? (
                        <Link to={`/candidates/${n.convertedToCandidateId}`} className="text-sm font-medium text-primary hover:underline">
                          {t('notes.viewProfile')}
                        </Link>
                      ) : (
                        <button
                          onClick={() => convert(n.id)}
                          className="px-3 py-1.5 text-sm font-medium border border-line dark:border-dark-line rounded-lg text-ink dark:text-white hover:border-primary hover:text-primary transition-colors"
                        >
                          {t('notes.convert')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <IntakeModal open={addOpen} initialMode="note" onClose={closeAdd} />
    </>
  );
}

export function NotesPage() {
  const t = useT();
  const showNew = useShowNew();
  const [addOpen, setAddOpen] = useState(false);
  return (
    <AppLayout
      title={t(showNew ? 'nav.contactNotes' : 'notes.title')}
      subtitle={t('notes.subtitle')}
      actions={
        <button onClick={() => setAddOpen(true)} className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-primary hover:bg-primary-hover text-white rounded-lg shadow-sm transition-colors">
          <span className="material-symbols-outlined text-[20px]">add</span>
          {t('notes.add')}
        </button>
      }
    >
      <NotesPanel addOpen={addOpen} onAddClose={() => setAddOpen(false)} />
    </AppLayout>
  );
}
