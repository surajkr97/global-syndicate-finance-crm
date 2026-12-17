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

const TWILIO_LINKS = [
  { key: 'voice', label: 'TwiML App: Voice request URL' },
  { key: 'inbound', label: 'Phone number: A call comes in' },
  { key: 'status', label: 'Phone number: Call status changes' },
];

function TwilioCard() {
  const t = useT();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [urls, setUrls] = useState(null);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({
    accountSid: '', authToken: '', apiKeySid: '', apiKeySecret: '', twimlAppSid: '',
    phoneNumber: '', defaultUserId: '', ringMobile: true, recordCalls: false,
  });

  const apply = useCallback((tw) => {
    setConfigured(Boolean(tw?.configured));
    setUrls(tw?.urls || null);
    setForm({
      accountSid: tw?.account_sid || '',
      authToken: '',
      apiKeySid: tw?.api_key_sid || '',
      apiKeySecret: '',
      twimlAppSid: tw?.twiml_app_sid || '',
      phoneNumber: tw?.phone_number ? `+${tw.phone_number}` : '',
      defaultUserId: tw?.default_user_id ? String(tw.default_user_id) : '',
      ringMobile: tw?.ring_mobile_default !== false,
      recordCalls: Boolean(tw?.recording_enabled),
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [connRes, usersRes] = await Promise.all([api.get('/telephony/connection'), api.get('/users')]);
      apply(connRes.data?.twilio);
      setUsers((usersRes.data?.items || []).filter((u) => u.is_active !== false));
    } catch (err) {
      setError(err.response?.data?.detail || t('We could not load the Twilio settings. Refresh the page to try again.'));
    } finally {
      setLoading(false);
    }
  }, [apply, t]);

  useEffect(() => { load(); }, [load]);

  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      // Blank fields keep what is saved: the IDs are only shown once everything is filled in.
      const payload = {
        twilio_default_user_id: form.defaultUserId ? Number(form.defaultUserId) : 0,
        twilio_ring_mobile_default: form.ringMobile,
        call_recording_enabled: form.recordCalls,
      };
      const fields = {
        twilio_account_sid: form.accountSid,
        twilio_auth_token: form.authToken,
        twilio_api_key_sid: form.apiKeySid,
        twilio_api_key_secret: form.apiKeySecret,
        twilio_twiml_app_sid: form.twimlAppSid,
        twilio_phone_number: form.phoneNumber,
      };
      Object.entries(fields).forEach(([key, value]) => {
        if (value.trim()) payload[key] = value.trim();
      });
      const data = (await api.put('/telephony/connection', payload)).data;
      apply(data?.twilio);
      setNotice(data?.twilio?.configured ? t('Saved. Calls now go through Twilio.') : t('Saved. Fill in every field to connect Twilio.'));
    } catch (err) {
      setError(err.response?.data?.detail || t('We could not save the Twilio settings. Check them and try again.'));
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm(t('Disconnect Twilio? The saved Twilio keys are deleted and calls go back to Exotel.'))) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const data = (await api.delete('/telephony/twilio')).data;
      apply(data?.twilio);
      setNotice(t('Twilio disconnected. Calls go through Exotel again.'));
    } catch (err) {
      setError(err.response?.data?.detail || t('We could not disconnect Twilio. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-[13px] text-muted">{t('Loading…')}</p>;

  return (
    <form onSubmit={save}>
      <SettingsSection
        as="div"
        title={t('Twilio')}
        help={t('While Twilio is connected, the Call button uses it instead of Exotel, and calls to the Twilio number ring the chosen person in the browser and on their mobile. Disconnect it to go back to Exotel.')}
        footer={(
          <>
            <button type="submit" disabled={saving} className="btn btn-primary disabled:opacity-50">
              {saving ? t('Saving…') : t('Save changes')}
            </button>
            {configured && (
              <button type="button" onClick={disconnect} disabled={saving} className="btn btn-secondary disabled:opacity-50">
                {t('Disconnect Twilio')}
              </button>
            )}
            <span className={`text-[13px] ${configured ? 'text-success' : 'text-muted'}`}>
              {configured ? t('Connected.') : t('Not connected yet.')}
            </span>
          </>
        )}
      >
        <FormError>{error}</FormError>
        {notice && <p className="text-[13px] text-success" role="status">{notice}</p>}
        <Field label={t('Account SID')}>
          <input value={form.accountSid} onChange={set('accountSid')} className="input font-mono" autoComplete="off" />
        </Field>
        <Field label={t('Auth token')} help={configured ? t('Leave empty to keep the saved token.') : undefined}>
          <input type="password" value={form.authToken} onChange={set('authToken')} className="input" autoComplete="new-password" />
        </Field>
        <Field label={t('API key SID')}>
          <input value={form.apiKeySid} onChange={set('apiKeySid')} className="input font-mono" autoComplete="off" />
        </Field>
        <Field label={t('API key secret')} help={configured ? t('Leave empty to keep the saved secret.') : undefined}>
          <input type="password" value={form.apiKeySecret} onChange={set('apiKeySecret')} className="input" autoComplete="new-password" />
        </Field>
        <Field label={t('TwiML App SID')}>
          <input value={form.twimlAppSid} onChange={set('twimlAppSid')} className="input font-mono" autoComplete="off" />
        </Field>
        <Field label={t('Twilio phone number')} help={t('Include the country code, for example +1 682 428 4367.')}>
          <input value={form.phoneNumber} onChange={set('phoneNumber')} className="input" autoComplete="off" />
        </Field>
        <Field label={t('Who answers calls from unknown numbers')} help={t('Callers who match a lead or client ring that record’s owner instead.')}>
          <select value={form.defaultUserId} onChange={set('defaultUserId')} className="input">
            <option value="">{t('No one')}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.full_name || u.email}</option>
            ))}
          </select>
        </Field>
        <label className="flex items-center gap-2 text-[13px] text-primary">
          <input type="checkbox" checked={form.ringMobile} onChange={set('ringMobile')} />
          {t('Also ring their mobile when a call comes in')}
        </label>
        <div>
          <label className="flex items-center gap-2 text-[13px] text-primary">
            <input type="checkbox" checked={form.recordCalls} onChange={set('recordCalls')} />
            {t('Record calls')}
          </label>
          <p className="mt-1 pl-6 text-[13px] text-muted">
            {t('Customers first hear: "This call may be recorded for quality and training purposes." Recordings stay in your Twilio account; people who can see a call can play it.')}
          </p>
        </div>
        {urls && (
          <div className="space-y-3 pt-2">
            <p className="text-[13px] text-muted">{t('Paste these links into Twilio, with the method set to HTTP POST.')}</p>
            {TWILIO_LINKS.map(({ key, label }) => (
              <div key={key}>
                <p className="text-[13px] font-medium text-primary mb-1">{t(label)}</p>
                <div className="flex items-start gap-2">
                  <input readOnly value={urls[key] || ''} className="input font-mono text-[12px]" onFocus={(e) => e.target.select()} aria-label={t(label)} />
                  <CopyButton value={urls[key] || ''} />
                </div>
              </div>
            ))}
          </div>
        )}
      </SettingsSection>
    </form>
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
                  title={t('Exotel')}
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
            <TwilioCard />
          </>
        )}
      </div>
    </div>
  );
}
