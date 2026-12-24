'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Paperclip, Send } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import { useAuth } from '../../contexts/AuthContext';
import { parseServerTime } from '../../lib/serverTime.cjs';
import AttachFiles, { emailForm } from './AttachFiles';
import EmailAttachments from './EmailAttachments';

const EMPTY = { to_email: '', cc: '', subject: '', body: '' };
const BOXES = [
  { key: 'inbound', label: 'Received', empty: 'No emails received yet.' },
  { key: 'outbound', label: 'Sent', empty: 'No emails sent yet.' },
];

function sentAgo(value) {
  const date = parseServerTime(value);
  return date ? formatDistanceToNow(date, { addSuffix: true }) : '';
}

export default function EmailPage() {
  const t = useT();
  const { user } = useAuth();
  const [box, setBox] = useState('outbound');
  const [form, setForm] = useState(EMPTY);
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [notice, setNotice] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [mailbox, setMailbox] = useState(null);

  const load = useCallback(async () => {
    setLoadError('');
    setLoading(true);
    try {
      const res = await api.get('/emails', { params: { direction: box } });
      setItems(res.data.items || []);
    } catch {
      setLoadError(t('Could not load emails.'));
    } finally {
      setLoading(false);
    }
  }, [box, t]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    api.get('/mailbox').then((res) => setMailbox(res.data)).catch(() => setMailbox(null));
  }, []);

  const ownMailbox = mailbox?.connected && mailbox.status === 'active';
  const current = BOXES.find((b) => b.key === box);

  const set = (key) => (e) => {
    setForm({ ...form, [key]: e.target.value });
    setNotice('');
  };

  const send = async (e) => {
    e.preventDefault();
    setSending(true);
    setSendError('');
    setNotice('');
    try {
      const payload = {
        to_email: form.to_email.trim(),
        subject: form.subject.trim(),
        body: form.body,
      };
      const cc = form.cc.split(/[,;]/).map((a) => a.trim()).filter(Boolean);
      if (cc.length) payload.cc = cc;
      const res = files.length
        ? await api.post('/emails/with-attachments', emailForm(payload, files))
        : await api.post('/emails', payload);
      if (res.data?.status === 'failed') {
        setSendError(t('The email could not be delivered. Check the address and try again.'));
      } else {
        setForm(EMPTY);
        setFiles([]);
        setNotice(t('Email sent.'));
      }
      if (box === 'outbound') await load();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const badAddress = Array.isArray(detail) && detail.some((d) => d?.loc?.includes('to_email'));
      const badCc = Array.isArray(detail) && detail.some((d) => d?.loc?.includes('cc'));
      if (badAddress) setSendError(t('This email address is not valid.'));
      else if (badCc) setSendError(t('Check the CC addresses.'));
      else setSendError(typeof detail === 'string' ? detail : t('Could not send the email. Try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Email')}</h1>
          <p className="page-subtitle">{t('Write to anyone by their email address')}</p>
        </div>
      </div>

      <div className="page-body grid grid-cols-1 lg:grid-cols-[minmax(0,32rem)_1fr] gap-4 items-start">
        <form onSubmit={send} className="panel px-5 py-4 space-y-3">
          <h2 className="text-[16px] font-semibold text-primary">{t('New email')}</h2>
          <p className="text-[13px] text-muted">
            {ownMailbox
              ? `${t('Sending from')} ${mailbox.email}`
              : t('Sending from the company email address.')}
            {mailbox && !ownMailbox && user?.role === 'sales' && (
              <>
                {' '}
                <Link href="/settings/email" className="text-accent hover:underline">
                  {mailbox.connected ? t('Reconnect your Hostinger email') : t('Connect your Hostinger email')}
                </Link>
              </>
            )}
          </p>
          <label className="block">
            <span className="block text-[13px] font-medium text-secondary mb-1">{t('To')}</span>
            <input type="email" required autoComplete="email" className="input w-full"
              placeholder="name@example.com" value={form.to_email} onChange={set('to_email')} />
          </label>
          <label className="block">
            <span className="block text-[13px] font-medium text-secondary mb-1">{t('Cc (optional)')}</span>
            <input type="email" multiple className="input w-full"
              placeholder={t('Separate addresses with commas')} value={form.cc} onChange={set('cc')} />
          </label>
          <label className="block">
            <span className="block text-[13px] font-medium text-secondary mb-1">{t('Subject')}</span>
            <input type="text" required maxLength={200} className="input w-full"
              value={form.subject} onChange={set('subject')} />
          </label>
          <label className="block">
            <span className="block text-[13px] font-medium text-secondary mb-1">{t('Message')}</span>
            <textarea required rows={8} maxLength={20000} className="input w-full"
              value={form.body} onChange={set('body')} />
          </label>
          <AttachFiles files={files} onChange={setFiles} disabled={sending} />
          {sendError && <p role="alert" className="text-[13px] text-error">{sendError}</p>}
          {notice && <p role="status" className="text-[13px] text-success">{notice}</p>}
          <button type="submit" disabled={sending} className="btn btn-primary inline-flex items-center gap-2">
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {sending ? t('Sending') : t('Send')}
          </button>
        </form>

        <section className="panel">
          <div role="tablist" aria-label={t('Emails')} className="flex gap-1 px-5 pt-4 pb-2">
            {BOXES.map((b) => (
              <button key={b.key} type="button" role="tab" aria-selected={box === b.key}
                onClick={() => { setBox(b.key); setOpenId(null); }}
                className={`btn ${box === b.key ? 'btn-primary' : 'btn-secondary'}`}>
                {t(b.label)}
              </button>
            ))}
          </div>
          {loading && (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-accent" aria-label={t('Loading')} />
            </div>
          )}
          {!loading && loadError && (
            <div className="flex flex-col items-center gap-3 py-10">
              <p className="text-[14px] text-error">{loadError}</p>
              <button type="button" onClick={load} className="btn btn-secondary">{t('Retry')}</button>
            </div>
          )}
          {!loading && !loadError && items.length === 0 && (
            <p className="px-5 py-10 text-center text-[14px] text-muted">{t(current.empty)}</p>
          )}
          {!loading && !loadError && items.length > 0 && (
            <ul className="divide-y divide-border-subtle">
              {items.map((row) => (
                <li key={row.id}>
                  <button type="button" onClick={() => setOpenId(openId === row.id ? null : row.id)}
                    aria-expanded={openId === row.id}
                    className="w-full text-left px-5 py-3 hover:bg-surface-elevated focus-visible:outline-none focus-visible:bg-surface-elevated">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[14px] font-medium text-primary truncate">{row.subject}</p>
                      <span className="text-[13px] text-muted shrink-0">{sentAgo(row.created_at)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 mt-0.5">
                      <p className="text-[13px] text-muted truncate">
                        {row.direction === 'inbound' ? `${t('From')} ${row.from_email || ''}` : `${t('To')} ${row.to_email}`}
                      </p>
                      <span className="flex items-center gap-2 shrink-0">
                        {row.attachments?.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[13px] text-muted">
                            <Paperclip size={13} aria-hidden="true" />
                            {row.attachments.length}
                            <span className="sr-only">{t('Attachments')}</span>
                          </span>
                        )}
                        {row.direction !== 'inbound' && (
                          <span className={`badge ${row.status === 'failed' ? 'badge-error' : 'badge-success'}`}>
                            {row.status === 'failed' ? t('Not delivered') : t('Sent')}
                          </span>
                        )}
                      </span>
                    </div>
                  </button>
                  {openId === row.id && (
                    <div className="px-5 pb-4">
                      {row.cc_emails?.length > 0 && (
                        <p className="mb-2 text-[13px] text-muted break-words">{t('Cc')}: {row.cc_emails.join(', ')}</p>
                      )}
                      <p className="text-[14px] text-secondary whitespace-pre-wrap break-words">{row.body}</p>
                      <EmailAttachments files={row.attachments} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
