'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../../contexts/AuthContext';
import api from '../../../services/api';

function canManage(user) {
  const role = user?.role;
  return role === 'admin' || role === 'md';
}

export default function PrivacySettingsPage() {
  const { user } = useAuth();
  const allowed = canManage(user);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [days, setDays] = useState(0);

  const load = useCallback(async () => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get('/privacy/retention');
      setDays(res.data.retention_days || 0);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load retention settings.');
    } finally {
      setLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    load();
  }, [load]);

  const onSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await api.put('/privacy/retention', { retention_days: Number(days) });
      setDays(res.data.retention_days || 0);
      setMessage('Saved.');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const onApply = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await api.post('/privacy/retention/apply');
      setMessage(`Erased ${res.data.erased} trashed lead(s).`);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not apply retention.');
    } finally {
      setSaving(false);
    }
  };

  const onExportMe = async () => {
    try {
      const res = await api.get('/privacy/me');
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'my-data.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not export your data.');
    }
  };

  return (
    <div className="min-h-full bg-page pb-10">
      <header className="page-header">
        <div>
          <h1 className="page-title">Privacy (GDPR / DPDP)</h1>
          <p className="text-sm text-slate-500 mt-1">
            Export or erase lead and client personal data. Tax invoices are not deleted.
          </p>
        </div>
      </header>

      <div className="page-body max-w-4xl space-y-6">
        <div className="panel p-5">
          <h2 className="text-sm font-semibold mb-2">Your account</h2>
          <button type="button" onClick={onExportMe}
            className="btn btn-secondary">
            Download my data
          </button>
        </div>
        {allowed && (
          <form onSubmit={onSave} className="panel p-5 space-y-4">
            {loading ? <p className="text-sm text-slate-500">Loading…</p> : (
              <>
                {error && <p className="text-sm text-error">{error}</p>}
                {message && <p className="text-sm text-success">{message}</p>}
                <label className="block text-sm font-medium">
                  Lead trash retention (days, 0 = off)
                  <input type="number" min={0} max={3650} value={days}
                    onChange={(e) => setDays(e.target.value)}
                    className="input mt-1 w-40" />
                </label>
                <p className="text-xs text-slate-500">
                  Apply erases PII on leads already in trash older than this many days.
                </p>
                <div className="flex gap-2">
                  <button type="submit" disabled={saving}
                    className="btn btn-primary disabled:opacity-50">
                    Save
                  </button>
                  <button type="button" onClick={onApply} disabled={saving}
                    className="btn btn-secondary disabled:opacity-50">
                    Apply now
                  </button>
                </div>
              </>
            )}
          </form>
        )}
        {!allowed && <Link href="/settings" className="text-sm underline">Back to settings</Link>}
      </div>
    </div>
  );
}
