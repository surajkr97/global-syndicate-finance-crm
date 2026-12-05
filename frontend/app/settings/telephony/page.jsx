'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, Check } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useT } from '../../../contexts/LocaleContext';
import api from '../../../services/api';

function canManage(user) {
  const role = user?.role;
  return role === 'admin' || role === 'md';
}

const IVR_LINKS = [
  { key: 'start', label: 'Greeting' },
  { key: 'menu_sales', label: 'After "press 1"' },
  { key: 'menu_support', label: 'After "press 2"' },
  { key: 'end_sales', label: 'After Sales agents' },
  { key: 'end_support', label: 'After Support agents' },
];

function CopyButton({ value }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button type="button" onClick={copy} className="btn btn-secondary shrink-0" aria-label={t('Copy')}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? t('Copied') : t('Copy')}
    </button>
  );
}

function IvrCard() {
  const t = useT();
  const [loading, setLoading] = useState(true);
  const [urls, setUrls] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/telephony/ivr/settings');
      setUrls(res.data?.configured ? res.data.urls : null);
    } catch (err) {
      setError(err.response?.data?.detail || t('Could not load IVR settings.'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { load(); }, [load]);

  const generate = async () => {
    if (urls && !window.confirm(t('Generate new links? The old links stop working immediately, so update them in Exotel right away.'))) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/telephony/ivr/settings/token');
      setUrls(res.data?.urls || null);
    } catch (err) {
      setError(err.response?.data?.detail || t('Could not create IVR links.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel p-5 space-y-3">
      <h2 className="text-sm font-semibold text-primary">{t('IVR (inbound calls)')}</h2>
      <p className="text-[13px] text-muted">
        {t('Exotel calls these links during an inbound call to play the menu and ring your agents.')}
        {' '}
        {t('Paste each link into the matching step of your Exotel call flow.')}
      </p>
      {error && <p className="text-[13px] text-error">{error}</p>}
      {loading ? (
        <p className="text-[13px] text-muted">{t('Loading…')}</p>
      ) : urls ? (
        <>
          <div className="space-y-2.5">
            {IVR_LINKS.map(({ key, label }) => (
              <div key={key}>
                <p className="text-[12px] font-medium text-muted mb-1">{t(label)}</p>
                <div className="flex items-center gap-2">
                  <input readOnly value={urls[key] || ''} className="input font-mono text-[12px]" onFocus={(e) => e.target.select()} aria-label={t(label)} />
                  <CopyButton value={urls[key] || ''} />
                </div>
              </div>
            ))}
          </div>
          <button type="button" onClick={generate} disabled={busy} className="btn btn-secondary">
            {busy ? t('Working…') : t('Generate new links')}
          </button>
        </>
      ) : (
        <button type="button" onClick={generate} disabled={busy} className="btn btn-primary">
          {busy ? t('Working…') : t('Create IVR links')}
        </button>
      )}
    </section>
  );
}

export default function TelephonySettingsPage() {
  const { user } = useAuth();
  const t = useT();
  const allowed = canManage(user);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sid, setSid] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [subdomain, setSubdomain] = useState('api.exotel.com');
  const [callerId, setCallerId] = useState('');
  const [configured, setConfigured] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const connRes = await api.get('/telephony/connection');
      if (connRes.data) {
        setConfigured(Boolean(connRes.data.configured));
        setSid(connRes.data.sid || '');
        setSubdomain(connRes.data.subdomain || 'api.exotel.com');
        setCallerId(connRes.data.caller_id || '');
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load telephony settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveExotel = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = { sid, subdomain, caller_id: callerId };
      if (apiKey.trim()) payload.api_key = apiKey.trim();
      if (apiToken.trim()) payload.api_token = apiToken.trim();
      const data = (await api.put('/telephony/connection', payload)).data;
      setConfigured(Boolean(data.configured));
      setSid(data.sid || '');
      setCallerId(data.caller_id || '');
      setApiToken('');
      setApiKey('');
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not save Exotel.');
    } finally {
      setSaving(false);
    }
  };

  const labelClass = 'block text-[12px] font-medium text-muted';

  return (
    <div className="min-h-full bg-page pb-10">
      <div className="page-header">
        <div>
          <p className="text-xs text-muted mb-1">
            <Link href="/settings" className="hover:underline">{t('Settings')}</Link>
            {' / '}{t('Telephony')}
          </p>
          <h1 className="page-title">{t('Telephony')}</h1>
          <p className="page-subtitle">
            {t('Inbound call menu and Exotel click-to-call. Agents answer on their phones.')}
          </p>
        </div>
      </div>
      <div className="page-body space-y-5">
        {error && <p className="text-[13px] text-error">{error}</p>}
        {!allowed ? (
          <p className="text-[13px] text-muted">{t('Only an admin or MD can change telephony settings.')}</p>
        ) : (
          <>
            <IvrCard />
            {loading ? (
              <p className="text-[13px] text-muted">{t('Loading…')}</p>
            ) : (
              <form onSubmit={saveExotel} className="panel p-5 space-y-3">
                <h2 className="text-sm font-semibold text-primary">Exotel click-to-call</h2>
                <p className="text-[13px] text-muted">
                  We dial the agent’s phone, then the customer. Set your user phone so you can be called.
                </p>
                <p className={`text-[13px] ${configured ? 'text-success' : 'text-muted'}`}>{configured ? 'Exotel is configured.' : 'Not configured yet.'}</p>
                <label className={labelClass}>
                  Account SID
                  <input value={sid} onChange={(e) => setSid(e.target.value)} className="input mt-1" />
                </label>
                <label className={labelClass}>
                  API key (defaults to SID)
                  <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="optional" className="input mt-1" />
                </label>
                <label className={labelClass}>
                  API token
                  <input type="password" value={apiToken} onChange={(e) => setApiToken(e.target.value)} placeholder={configured ? 'unchanged' : ''} className="input mt-1" />
                </label>
                <label className={labelClass}>
                  Subdomain
                  <input value={subdomain} onChange={(e) => setSubdomain(e.target.value)} className="input mt-1" />
                </label>
                <label className={labelClass}>
                  ExoPhone / Caller ID
                  <input value={callerId} onChange={(e) => setCallerId(e.target.value)} className="input mt-1" />
                </label>
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving ? 'Saving…' : 'Save Exotel'}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
