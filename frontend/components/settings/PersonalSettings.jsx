'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useT } from '../../contexts/LocaleContext';
import { roleLabel } from '../../lib/chatFormat.cjs';
import NotificationPreferencesPanel from '../shared/NotificationPreferencesPanel';
import { Field, FormError } from './SettingsParts';

const EMPTY_PW = { current_password: '', new_password: '', confirm_password: '' };

export function SettingsRow({ title, children }) {
  return (
    <section className="grid gap-3 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
      <h2 className="text-[15px] font-semibold text-primary lg:pt-3.5">{title}</h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function PasswordForm() {
  const t = useT();
  const [pw, setPw] = useState(EMPTY_PW);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const set = (key) => (e) => { setPw({ ...pw, [key]: e.target.value }); setDone(false); };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (pw.new_password !== pw.confirm_password) {
      setError(t('The new passwords do not match.'));
      return;
    }
    setSaving(true);
    try {
      await api.post('/auth/change-password', {
        current_password: pw.current_password,
        new_password: pw.new_password,
      });
      setPw(EMPTY_PW);
      setDone(true);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not change the password. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="panel">
      <div className="grid gap-4 p-5 sm:grid-cols-2">
        <div className="sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]">
          <Field label={t('Current password')}>
            <input type="password" required autoComplete="current-password" className="input w-full"
              value={pw.current_password} onChange={set('current_password')} />
          </Field>
        </div>
        <Field label={t('New password')} help={t('At least 8 characters.')}>
          <input type="password" required minLength={8} autoComplete="new-password" className="input w-full"
            value={pw.new_password} onChange={set('new_password')} />
        </Field>
        <Field label={t('Repeat new password')}>
          <input type="password" required minLength={8} autoComplete="new-password" className="input w-full"
            value={pw.confirm_password} onChange={set('confirm_password')} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border-subtle bg-surface-elevated px-5 py-3">
        <button type="submit" disabled={saving} className="btn btn-primary">
          {saving && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
          {t('Change password')}
        </button>
        <FormError>{error}</FormError>
        {done && <p role="status" className="text-[13px] text-success">{t('Password changed.')}</p>}
      </div>
    </form>
  );
}

/**
 * The signed-in person's own settings: their details, password and notifications.
 * Role pages pass extra sections (a manager's team) as children.
 */
export default function PersonalSettings({ title = 'Settings', subtitle, children }) {
  const { user } = useAuth();
  const t = useT();

  if (!user) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center" aria-busy="true">
        <Loader2 className="h-6 w-6 animate-spin text-muted" aria-hidden="true" />
      </div>
    );
  }

  const details = [
    { label: t('Name'), value: user.full_name },
    { label: t('Email'), value: user.email },
    { label: t('Phone'), value: user.phone, help: t('Calls from the CRM ring this number.') },
    { label: t('Role'), value: t(roleLabel(user.role)) },
  ];

  return (
    <div className="min-h-full bg-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">{t(title)}</h1>
          <p className="page-subtitle">{subtitle || t('Your details, password and notifications')}</p>
        </div>
      </header>

      <div className="page-body space-y-8">
        <SettingsRow title={t('Your details')}>
          <div className="panel">
            <dl className="grid gap-x-8 gap-y-4 p-5 sm:grid-cols-2">
              {details.map((d) => (
                <div key={d.label} className="min-w-0">
                  <dt className="text-[13px] text-muted">{d.label}</dt>
                  <dd className="mt-0.5 break-words text-[15px] font-medium text-primary tabular-nums">
                    {d.value || <span className="font-normal text-muted">{t('Not added')}</span>}
                  </dd>
                  {d.help && <dd className="mt-0.5 text-xs text-muted">{d.help}</dd>}
                </div>
              ))}
            </dl>
            <p className="border-t border-border-subtle px-5 py-3 text-[13px] text-muted">
              {t('To change these, ask your admin.')}
            </p>
          </div>
        </SettingsRow>

        <SettingsRow title={t('Password')}>
          <PasswordForm />
        </SettingsRow>

        {children}

        <SettingsRow title={t('Notifications')}>
          <NotificationPreferencesPanel />
        </SettingsRow>

        <SettingsRow title={t('More')}>
          <Link
            href="/settings"
            className="panel group flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-surface-elevated"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium text-primary">{t('Sign-in, email, calendar and leave')}</span>
              <span className="block text-[13px] text-muted">{t('Two-factor sign-in, connected mailbox and calendar, leave requests.')}</span>
            </span>
            <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted group-hover:text-primary" />
          </Link>
        </SettingsRow>
      </div>
    </div>
  );
}
