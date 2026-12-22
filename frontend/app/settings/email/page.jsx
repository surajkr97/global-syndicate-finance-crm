'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useT } from '../../../contexts/LocaleContext';
import { SettingsSection, Field, FormError } from '../../../components/settings/SettingsParts';

function when(iso) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso));
}

function ConnectForm({ initialEmail, again, onConnected }) {
  const t = useT();
  const [form, setForm] = useState({ email: initialEmail || '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/mailbox/hostinger', form);
      setForm((f) => ({ ...f, password: '' }));
      onConnected(res.data);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not connect. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <SettingsSection
        title={again ? t('Connect again') : t('Connect your Hostinger email')}
        help={t('Use the address and password you use for Hostinger webmail. If you turned on two-step login in Hostinger, use an app password.')}
        footer={(
          <button type="submit" disabled={busy} className="btn btn-primary">
            {busy ? t('Checking with Hostinger…') : t('Connect')}
          </button>
        )}
      >
        <Field label={t('Email address')}>
          <input
            type="email"
            autoComplete="username"
            className="input w-full sm:max-w-sm"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            required
          />
        </Field>
        <Field label={t('Password')} help={t('Kept encrypted and never shown again.')}>
          <input
            type="password"
            autoComplete="current-password"
            className="input w-full sm:max-w-sm"
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            required
          />
        </Field>
        <FormError>{error ? t(error) : null}</FormError>
      </SettingsSection>
    </form>
  );
}

export default function EmailSettingsPage() {
  const t = useT();
  const { user } = useAuth();
  const isSales = user?.role === 'sales';
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/mailbox');
      setStatus(res.data);
    } catch {
      setError('Could not load your email settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const checkNow = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.post('/mailbox/sync');
      setNotice(`${t('New emails brought in:')} ${res.data.imported}`);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not check the mailbox. Try again.');
    } finally {
      await load();
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.delete('/mailbox');
      setNotice(t('Disconnected. Emails now go from the company address.'));
      await load();
    } catch {
      setError('Could not disconnect. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const hostinger = status?.connected && status.provider === 'hostinger' ? status : null;
  const broken = hostinger?.status === 'error';

  return (
    <div className="min-h-full bg-page">
      <header className="page-header">
        <div>
          <p className="mb-1 text-[13px] text-muted">
            <Link href="/settings" className="hover:text-primary">{t('Settings')}</Link>
          </p>
          <h1 className="page-title">{t('Email account')}</h1>
          <p className="page-subtitle">{t('Send from your own Hostinger email and keep emails with leads in the CRM')}</p>
        </div>
      </header>

      <div className="page-body max-w-5xl space-y-6">
        {error && <FormError>{t(error)}</FormError>}
        {notice && <p role="status" className="text-[13px] text-success">{notice}</p>}

        {loading ? (
          <p className="text-[13px] text-muted" aria-busy="true">{t('Loading…')}</p>
        ) : !isSales ? (
          <div className="panel px-6 py-10 text-center text-[14px] text-muted">
            {t('Only sales reps connect an email account. Emails from the CRM go from the company address.')}
          </div>
        ) : (
          <>
            {hostinger && (
              <SettingsSection
                title={t('Your Hostinger email')}
                help={t('Emails you send from the CRM go from this address. Every 10 minutes the CRM brings in emails with your leads and clients.')}
                footer={(
                  <>
                    {!broken && (
                      <button type="button" onClick={checkNow} disabled={busy} className="btn btn-primary">
                        {busy ? t('Checking…') : t('Check now')}
                      </button>
                    )}
                    <button type="button" onClick={disconnect} disabled={busy} className="btn btn-secondary">{t('Disconnect')}</button>
                  </>
                )}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[15px] font-medium text-primary">{hostinger.email}</span>
                  <span className={`badge ${broken ? 'badge-error' : 'badge-success'}`}>{broken ? t('Needs reconnecting') : t('Connected')}</span>
                </div>
                {broken && <FormError>{t(hostinger.error || 'Hostinger no longer accepts this password. Connect the mailbox again.')}</FormError>}
                <p className="text-[13px] text-muted">
                  {hostinger.last_synced_at ? `${t('Last checked:')} ${when(hostinger.last_synced_at)}` : t('Not checked yet. Your emails with leads from the last 30 days will appear within 10 minutes.')}
                </p>
              </SettingsSection>
            )}
            {(!hostinger || broken) && (
              <ConnectForm
                initialEmail={hostinger?.email || user?.email}
                again={broken}
                onConnected={(data) => { setStatus(data); setNotice(t('Connected. Emails you send from the CRM now go from your address.')); }}
              />
            )}
            {!hostinger && (
              <p className="text-[13px] text-muted">{t('Until you connect, emails you send from the CRM go from the company address, and replies come to you.')}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
