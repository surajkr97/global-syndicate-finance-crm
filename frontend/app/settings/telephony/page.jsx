'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, Check } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useT } from '../../../contexts/LocaleContext';
import api from '../../../services/api';
import { SettingsSection, Field, FormError } from '../../../components/settings/SettingsParts';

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
    if (urls && !window.confirm(t('Generate new links? The old links stop working immediately, so update them with your phone provider right away.'))) {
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
    <SettingsSection
      title={t('IVR (inbound calls)')}
      help={`${t('Your phone provider calls these links during an inbound call to play the menu and ring your agents.')} ${t('Paste each link into the matching step of your call flow.')}`}
      footer={urls ? (
        <button type="button" onClick={generate} disabled={busy} className="btn btn-secondary">
          {busy ? t('Working…') : t('Generate new links')}
        </button>
      ) : null}
    >
      <FormError>{error}</FormError>
      {loading ? (
        <p className="text-[13px] text-muted">{t('Loading…')}</p>
      ) : urls ? (
        <div className="space-y-3">
          {IVR_LINKS.map(({ key, label }) => (
            <div key={key}>
              <p className="text-[13px] font-medium text-primary mb-1">{t(label)}</p>
              <div className="flex items-start gap-2">
                <textarea readOnly rows={2} value={urls[key] || ''} className="input font-mono text-[12px] leading-5 break-all resize-none" onFocus={(e) => e.target.select()} aria-label={t(label)} />
                <CopyButton value={urls[key] || ''} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div>
          <p className="text-[13px] text-muted mb-3">{t('No links yet. Create them, then add each one to your call flow.')}</p>
          <button type="button" onClick={generate} disabled={busy} className="btn btn-primary">
            {busy ? t('Working…') : t('Create IVR links')}
          </button>
        </div>
      )}
    </SettingsSection>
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
      setError(err.response?.data?.detail || 'We could not load the telephony settings. Refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveConnection = async (e) => {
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
      setError(err.response?.data?.detail || 'We could not save these details. Check the account ID and token, then try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-full bg-page pb-10">
      <header className="page-header">
        <div>
          <p className="mb-1 text-[13px] text-muted">
            <Link href="/settings" className="hover:text-primary">{t('Settings')}</Link>
          </p>
          <h1 className="page-title">{t('Telephony')}</h1>
          <p className="page-subtitle">
            {t('Inbound call menu and click-to-call. Agents answer on their phones.')}
          </p>
        </div>
      </header>
      <div className="page-body space-y-5">
        <FormError>{error}</FormError>
        {!allowed ? (
          <p className="text-[13px] text-muted">{t('Only an admin or MD can change telephony settings.')}</p>
        ) : (
          <>
            <IvrCard />
            {loading ? (
              <p className="text-[13px] text-muted">{t('Loading…')}</p>
            ) : (
              <form onSubmit={saveConnection}>
                <SettingsSection
                  as="div"
                  title={t('Click-to-call')}
                  help={t('We dial the agent’s phone, then the customer. Set your user phone so you can be called.')}
                  footer={(
                    <>
                      <button type="submit" disabled={saving} className="btn btn-primary disabled:opacity-50">
                        {saving ? t('Saving…') : t('Save changes')}
                      </button>
                      <span className={`text-[13px] ${configured ? 'text-success' : 'text-muted'}`}>
                        {configured ? t('Connected.') : t('Not connected yet.')}
                      </span>
                    </>
                  )}
                >
                  <Field label={t('Account ID')}>
                    <input value={sid} onChange={(e) => setSid(e.target.value)} className="input" />
                  </Field>
                  <Field label={t('API key')} help={t('Optional. Leave empty to use the account ID.')}>
                    <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} className="input" />
                  </Field>
                  <Field label={t('API token')} help={configured ? t('Leave empty to keep the saved token.') : undefined}>
                    <input type="password" value={apiToken} onChange={(e) => setApiToken(e.target.value)} className="input" autoComplete="new-password" />
                  </Field>
                  <Field label={t('Subdomain')}>
                    <input value={subdomain} onChange={(e) => setSubdomain(e.target.value)} className="input" />
                  </Field>
                  <Field label={t('Business phone number (caller ID)')}>
                    <input value={callerId} onChange={(e) => setCallerId(e.target.value)} className="input" />
                  </Field>
                </SettingsSection>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
