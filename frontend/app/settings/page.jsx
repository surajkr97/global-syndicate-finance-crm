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
      { href: "/settings/email", title: "Email", text: "Connect Gmail or Outlook to send and log mail on records." },
      { href: "/settings/calendar", title: "Calendar", text: "Add CRM meetings to Google Calendar or Outlook." },
      { href: "/settings/privacy", title: "Privacy", text: "Download your data. Admins can export or erase client and lead details." },
      { href: "/settings/leave", title: "Leave", text: "Apply for leave and track your requests." },
    ],
  },
  {
    title: "Sales setup",
    rows: [
      { href: "/settings/quote-plans", title: "Quote plans", text: "Plans, default prices and scope points used in quotations." },
      { href: "/settings/email-templates", title: "Email templates", text: "Saved subject and body text for emails." },
      { href: "/settings/lead-sheet", title: "Google Sheet leads", text: "Pull new rows from a shared Google Sheet. People already in the CRM are skipped." },
      { href: "/settings/territories", title: "Lead routing", text: "Send leads to teams by service type or source.", admin: true },
      { href: "/settings/scoring", title: "Lead and deal scoring", text: "Point rules that rank leads and deals by how likely they are to close.", admin: true },
      { href: "/settings/predictions", title: "Win and churn forecasts", text: "Chance of winning a deal and risk of losing a client, learned from your history.", admin: true },
      { href: "/settings/approvals", title: "Deal and discount approvals", text: "Limits above which a deal or discount needs approval.", admin: true },
      { href: "/settings/price-books", title: "Price books", text: "Price lists. The default list prices products on quotes and invoices.", admin: true },
    ],
  },
  {
    title: "Calls and messages",
    rows: [
      { href: "/settings/telephony", title: "Telephony", text: "Set up inbound call menu and Exotel click-to-call.", admin: true },
      { href: "/settings/whatsapp", title: "WhatsApp", text: "Gupshup connection and approved message templates.", admin: true },
      { href: "/campaigns", title: "Email campaigns", text: "Send one message to a list of leads or clients.", admin: true },
      { href: "/mass-email", title: "Mass email", text: "Send a one-time email to up to 25 people at once, 100 a day.", admin: true },
      { href: "/cases", title: "Cases", text: "Customer requests, including the support form on your website.", admin: true },
    ],
  },
  {
    title: "Accounting and tax",
    rows: [
      { href: "/settings/accounting", title: "Tally and QuickBooks", text: "Send invoices to your accounting software.", admin: true },
      { href: "/settings/einvoice", title: "GST e-invoice", text: "Government portal login used to get an invoice reference number.", admin: true },
    ],
  },
  {
    title: "Company and integrations",
    rows: [
      { href: "/settings/api-keys", title: "API keys", text: "Keys that let other software read or write CRM data.", admin: true },
      { href: "/settings/webhooks", title: "Webhooks", text: "Send a signed message to another system when a lead, deal or invoice changes.", admin: true },
      { href: "/settings/sso", title: "Single sign-on", text: "Let staff sign in with the company identity provider (SAML).", admin: true },
      { href: "/settings/modules", title: "Custom modules", text: "Record types your company defines, with their own fields.", admin: true },
      { href: "/settings/marketplace", title: "Apps", text: "Built-in apps. Install one to pin its feature to your menu.", admin: true },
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
