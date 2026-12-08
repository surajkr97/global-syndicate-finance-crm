'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Mail, RefreshCw, Unplug } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import api from '../../../services/api';

function errorCopy(code) {
  if (code === 'denied') return 'Mailbox connection was cancelled or denied.';
  if (code === 'provider') return 'That email provider is not available.';
  return 'Could not connect mailbox.';
}

function EmailSettingsInner() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/mailbox');
      setStatus(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load mailbox status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (searchParams.get('mailbox') === 'success') {
      setNotice('Mailbox connected.');
    }
    const err = searchParams.get('mailbox_error');
    if (err) setError(errorCopy(err));
  }, [searchParams]);

  const connect = (provider) => {
    window.location.href = `/api/mailbox/oauth/${provider}/start`;
  };

  const disconnect = async () => {
    setBusy(true);
    setError('');
    try {
      await api.delete('/mailbox');
      setNotice('Mailbox disconnected.');
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not disconnect.');
    } finally {
      setBusy(false);
    }
  };

  const syncNow = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/mailbox/sync');
      setNotice(`Imported ${res.data.imported} matching message(s).`);
      await load();
    } catch (err) {
      setError(err.response?.data?.detail || 'Sync failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full bg-page pb-10">
      <header className="page-header">
        <div>
          <p className="text-xs text-slate-400 mb-1">
            <Link href="/settings" className="mb-1 inline-block text-[13px] text-muted hover:text-primary">Settings</Link>
            {' / Email'}
          </p>
          <h1 className="page-title">Email</h1>
          <p className="page-subtitle">
            Connect Gmail or Outlook to send from CRM and log matching mail on leads, clients, and deals.
          </p>
        </div>
      </header>

      <div className="page-body max-w-4xl space-y-6">
        {error && <p className="text-sm text-error">{error}</p>}
        {notice && <p className="text-sm text-success">{notice}</p>}

        {loading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : (
          <div className="panel p-5 space-y-4">
            {status?.connected ? (
              <>
                <p className="text-sm text-slate-800 dark:text-slate-100">
                  Connected as <span className="font-semibold">{status.email}</span>
                  {status.provider ? ` (${status.provider})` : ''}
                </p>
                {status.status === 'error' && (
                  <p className="text-xs text-error">Mailbox reported an error. Reconnect or sync again.</p>
                )}
                {status.last_synced_at && (
                  <p className="text-xs text-slate-500">Last sync: {status.last_synced_at}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={syncNow}
                    disabled={busy}
                    className="btn btn-primary disabled:opacity-50"
                  >
                    <RefreshCw size={12} />
                    Sync now
                  </button>
                  <button
                    type="button"
                    onClick={disconnect}
                    disabled={busy}
                    className="btn btn-secondary disabled:opacity-50"
                  >
                    <Unplug size={12} />
                    Disconnect
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  No mailbox connected{user?.email ? ` for ${user.email}` : ''}. SMTP still works for outbound send.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => connect('google')}
                    disabled={!status?.providers?.google}
                    className="btn btn-primary disabled:opacity-50"
                  >
                    <Mail size={12} />
                    Connect Gmail
                  </button>
                  <button
                    type="button"
                    onClick={() => connect('microsoft')}
                    disabled={!status?.providers?.microsoft}
                    className="btn btn-secondary disabled:opacity-50"
                  >
                    Connect Outlook
                  </button>
                </div>
                {!status?.providers?.google && !status?.providers?.microsoft && (
                  <p className="text-xs text-slate-400">
                    Email OAuth is not configured on this server. Ask an operator to set Google/Microsoft OAuth client credentials and add mailbox callback URLs.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function EmailSettingsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading…</div>}>
      <EmailSettingsInner />
    </Suspense>
  );
}
