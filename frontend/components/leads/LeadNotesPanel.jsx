'use client';

import { useState } from 'react';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

function ago(iso) {
  try {
    return iso ? formatDistanceToNow(parseISO(iso), { addSuffix: true }) : '';
  } catch {
    return '';
  }
}

export default function LeadNotesPanel({ lead, canAdd, onChanged }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const notes = lead.notes_list || [];

  const save = async (e) => {
    e.preventDefault();
    const content = text.trim();
    if (!content) return;
    setSaving(true);
    setError('');
    try {
      await api.post(`/leads/${lead.id}/notes`, { content });
      setText('');
      setAdding(false);
      if (onChanged) await onChanged();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not save the note.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="text-[16px] font-semibold text-primary">{t('Notes')}</h2>
        {canAdd && !adding && (
          <button type="button" onClick={() => setAdding(true)} className="text-[14px] text-accent hover:underline">{t('Add Note')}</button>
        )}
      </div>
      <div className="px-5 py-4 space-y-4">
        {adding && (
          <form onSubmit={save} className="space-y-2">
            <label className="block">
              <span className="sr-only">{t('Note')}</span>
              <textarea
                rows={3}
                maxLength={5000}
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="input min-h-[5rem] py-2"
                autoFocus
              />
            </label>
            {error && <p role="alert" className="text-[13px] text-error">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={saving || !text.trim()} className="btn btn-primary disabled:opacity-50">
                {saving && <Loader2 size={14} className="animate-spin" />}
                {t('Save note')}
              </button>
              <button type="button" onClick={() => { setAdding(false); setText(''); setError(''); }} className="btn btn-ghost">
                {t('Cancel')}
              </button>
            </div>
          </form>
        )}
        {lead.notes && (
          <div>
            <p className="text-[14px] text-primary leading-relaxed whitespace-pre-wrap">{lead.notes}</p>
            <p className="mt-1 text-[13px] text-muted">{t('Added when the lead came in')}</p>
          </div>
        )}
        {notes.map((note) => (
          <div key={note.id} className={lead.notes ? 'pt-4 border-t border-border-subtle' : ''}>
            <p className="text-[14px] text-primary leading-relaxed whitespace-pre-wrap">{note.content}</p>
            <p className="mt-1 text-[13px] text-muted">{note.created_by_name || t('System')}, {ago(note.created_at)}</p>
          </div>
        ))}
        {!lead.notes && notes.length === 0 && !adding && (
          <p className="text-[14px] text-muted py-2">{t('No notes yet.')}</p>
        )}
      </div>
    </section>
  );
}
