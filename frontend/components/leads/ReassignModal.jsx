'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

export default function ReassignModal({ isOpen, onClose, onReassign, currentAssigneeId }) {
  const t = useT();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [selectedUser, setSelectedUser] = useState('');
  const [failed, setFailed] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return undefined;
    let live = true;
    setSelectedUser('');
    setLoading(true);
    setFailed(false);
    api.get('/users?role=sales')
      .then((res) => {
        if (live) setMembers((res.data?.items || []).filter((m) => m.id !== currentAssigneeId));
      })
      .catch(() => { if (live) setFailed(true); })
      .finally(() => { if (live) setLoading(false); });
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      live = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, currentAssigneeId]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      await onReassign(Number(selectedUser));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[8vh]" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="reassign-title"
        onSubmit={handleSubmit}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id="reassign-title" className="text-[16px] font-semibold text-primary">{t('Reassign lead')}</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost px-2" aria-label={t('Close')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="px-5 py-4">
          {loading ? (
            <p className="flex items-center gap-2 text-[14px] text-muted">
              <Loader2 size={14} className="animate-spin" aria-hidden="true" /> {t('Loading…')}
            </p>
          ) : failed ? (
            <p role="alert" className="text-[13px] text-error">{t('Could not load team members.')}</p>
          ) : members.length === 0 ? (
            <p className="text-[14px] text-muted">{t('No other team members available for reassignment.')}</p>
          ) : (
            <label className="block">
              <span className="mb-1 block text-[13px] text-muted">{t('New owner')}</span>
              <select required value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)} className="input">
                <option value="" disabled>{t('Choose a team member')}</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>{member.full_name}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" onClick={onClose} className="btn btn-ghost">{t('Cancel')}</button>
          <button type="submit" disabled={submitting || !selectedUser} className="btn btn-primary disabled:opacity-50">
            {submitting && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
            {t('Reassign')}
          </button>
        </div>
      </form>
    </div>
  );
}
