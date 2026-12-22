'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useT } from '../../contexts/LocaleContext';
import NotificationPreferencesPanel from '../../components/shared/NotificationPreferencesPanel';

const SECTIONS = [
  {
    title: "Your account",
    rows: [
      { href: "/settings/security", title: "Two-factor sign-in", text: "Protect your sign-in with a code from an authenticator app." },
      { href: "/settings/privacy", title: "Privacy", text: "Download your data. Admins can export or erase client and lead details." },
      { href: "/settings/leave", title: "Leave", text: "Apply for leave and track your requests." },
    ],
  },
  {
    title: "Sales setup",
    rows: [
      { href: "/settings/email-templates", title: "Email templates", text: "Saved subject and body text for emails." },
      { href: "/settings/lead-sheet", title: "Google Sheet leads", text: "Pull new rows from a shared Google Sheet. People already in the CRM are skipped.", admin: true },
      { href: "/settings/territories", title: "Lead routing", text: "Send leads to teams by service type or source.", admin: true },
    ],
  },
  {
    title: "Calls and messages",
    rows: [
      { href: "/settings/telephony", title: "Telephony", text: "Set up the inbound call menu and click-to-call.", admin: true },
    ],
  },
];

export default function SettingsHomePage() {
  const { user } = useAuth();
  const t = useT();
  const canManage = user?.role === 'admin' || user?.role === 'md';

  return (
    <div className="min-h-full bg-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">{t('Settings')}</h1>
          <p className="page-subtitle">
            {t('Preferences and setup for')} {user?.full_name || user?.email || t('your account')}
          </p>
        </div>
      </header>

      <div className="page-body space-y-8">
        {SECTIONS.map((section) => {
          const rows = section.rows.filter((r) => !r.admin || canManage);
          if (!rows.length) return null;
          return (
            <section key={section.title} className="grid gap-3 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
              <h2 className="text-[15px] font-semibold text-primary lg:pt-3.5">{t(section.title)}</h2>
              <ul className="panel divide-y divide-border-subtle">
                {rows.map((row) => (
                  <li key={row.href}>
                    <Link
                      href={row.href}
                      className="group flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-surface-elevated"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-primary">{t(row.title)}</span>
                        <span className="block text-[13px] text-muted">{t(row.text)}</span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted group-hover:text-primary" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        <section className="grid gap-3 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
          <h2 className="text-[15px] font-semibold text-primary lg:pt-3.5">{t('Notifications')}</h2>
          <NotificationPreferencesPanel />
        </section>
      </div>
    </div>
  );
}
