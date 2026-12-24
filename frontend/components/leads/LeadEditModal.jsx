'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

const FIELDS = [
  { name: 'name', label: 'Full name', type: 'text', required: true },
  { name: 'phone', label: 'Phone', type: 'tel' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'company', label: 'Company', type: 'text' },
];

function detailsFrom(lead) {
  return {
    name: lead?.name || '',
    company: lead?.company || '',
    email: lead?.email || '',
    phone: lead?.phone || '',
  };
}

export default function LeadEditModal({ isOpen, onClose, onSaved, lead, fieldDefs = [] }) {
  const t = useT();
  const [form, setForm] = useState(detailsFrom(lead));
  const [custom, setCustom] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return undefined;
    setForm(detailsFrom(lead));
    setCustom(lead?.custom_fields || {});
    setError('');
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, lead]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = fieldDefs.length > 0 ? { ...form, custom_fields: custom } : form;
      await api.put(`/leads/${lead.id}`, body);
      await onSaved();
      onClose();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not save this lead.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[8vh]" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-lead-title"
        onSubmit={handleSubmit}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[84vh] w-full max-w-md flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 id="edit-lead-title" className="text-[16px] font-semibold text-primary">{t('Edit lead')}</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost px-2" aria-label={t('Close')}>
            <X size={16} />
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto px-5 py-4">
          {FIELDS.map((field) => (
            <label key={field.name} className="block">
              <span className="mb-1 block text-[13px] text-muted">{t(field.label)}</span>
              <input
                type={field.type}
                required={field.required}
                value={form[field.name]}
                onChange={(e) => setForm({ ...form, [field.name]: e.target.value })}
                className="input"
              />
            </label>
          ))}
          {fieldDefs.map((f) => (
            <label key={f.id} className="block">
              <span className="mb-1 block text-[13px] text-muted">{f.name}</span>
              {f.field_type === 'picklist' ? (
                <select
                  value={custom[f.field_key] || ''}
                  onChange={(e) => setCustom({ ...custom, [f.field_key]: e.target.value })}
                  className="input"
                >
                  <option value="">{t('Select')}</option>
                  {(f.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              ) : (
                <input
                  type={f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : 'text'}
                  value={custom[f.field_key] || ''}
                  onChange={(e) => setCustom({ ...custom, [f.field_key]: e.target.value })}
                  className="input"
                />
              )}
            </label>
          ))}
          {error && <p role="alert" className="text-[13px] text-error">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" onClick={onClose} className="btn btn-ghost">{t('Cancel')}</button>
          <button type="submit" disabled={saving} className="btn btn-primary disabled:opacity-50">
            {saving && <Loader2 size={14} className="animate-spin" />}
            {t('Save changes')}
          </button>
        </div>
      </form>
    </div>
  );
}
