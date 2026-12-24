'use client';

import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import api from '../../services/api';
import { parseServerTime } from '../../lib/serverTime.cjs';
import { useT } from '../../contexts/LocaleContext';
import AttachFiles, { emailForm } from '../email/AttachFiles';

export default function LeadEmailPanel({ leadId, leadEmail, clientId, dealId, contactEmail, hideHistory, onChanged }) {
  const t = useT();
  const toAddress = contactEmail || leadEmail;
  const [items, setItems] = useState([]);
  const [files, setFiles] = useState([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [toEmail, setToEmail] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [cc, setCc] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [mailbox, setMailbox] = useState(null);

  const listParams = () => {
    if (leadId) return { lead_id: leadId };
    if (clientId) return { client_id: clientId };
    if (dealId) return { deal_id: dealId };
    return {};
  };

  const load = async () => {
    if (hideHistory) {
      setItems([]);
      return;
    }
    const res = await api.get('/emails', { params: listParams() });
    setItems(res.data.items || []);
  };

  useEffect(() => {
    if (!leadId && !clientId && !dealId) return;
    load().catch(() => setItems([]));
    api.get('/mailbox').then((res) => setMailbox(res.data)).catch(() => setMailbox(null));
  }, [leadId, clientId, dealId, hideHistory]);

  const handleSend = async (e) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const payload = { subject, body };
      if (leadId) payload.lead_id = Number(leadId);
      if (clientId) payload.client_id = Number(clientId);
      if (dealId) payload.deal_id = Number(dealId);
      const dest = toAddress || toEmail.trim();
      if (!leadId && !clientId && dest) payload.to_email = dest;
      const ccList = cc.split(/[,;]/).map((a) => a.trim()).filter(Boolean);
      if (ccList.length) payload.cc = ccList;
      const res = files.length
        ? await api.post('/emails/with-attachments', emailForm(payload, files))
        : await api.post('/emails', payload);
      if (res.data?.status === 'failed') {
        setError(t('The email could not be delivered. Check the address and try again.'));
      } else {
        setSubject('');
        setBody('');
        setToEmail('');
        setCc('');
        setShowCc(false);
        setFiles([]);
      }
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      const detail = err.response?.data?.detail;
      const badCc = Array.isArray(detail) && detail.some((d) => d?.loc?.includes('cc'));
      setError(typeof detail === 'string' ? detail : badCc ? t('Check the CC addresses.') : 'Could not send email');
    } finally {
      setSending(false);
    }
  };

  const canSend = Boolean(toAddress || toEmail.trim());

  return (
    <div className="panel px-5 py-4">
      <h2 className="text-[16px] font-semibold text-primary mb-3">Email</h2>
      {mailbox && (
        <p className="text-[13px] text-muted mb-3">
          {mailbox.connected && mailbox.status === 'active'
            ? `Sending from ${mailbox.email}`
            : 'Sending from the company email address.'}
        </p>
      )}
      <form onSubmit={handleSend} className="space-y-2 mb-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-muted">
            To: {toAddress || 'enter an address'}
          </p>
          {!showCc && (
            <button type="button" onClick={() => setShowCc(true)} className="text-[13px] text-accent hover:underline">
              {t('Add Cc')}
            </button>
          )}
        </div>
        {!toAddress && (
          <label className="block">
            <span className="sr-only">To</span>
            <input
              type="email"
              required
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
              placeholder="to@example.com"
              className="input"
            />
          </label>
        )}
        {showCc && (
          <label className="flex items-center gap-2">
            <span className="shrink-0 text-[13px] text-muted">{t('Cc')}:</span>
            <input
              type="email"
              multiple
              autoFocus
              value={cc}
              onChange={(e) => setCc(e.target.value)}
              placeholder={t('Separate addresses with commas')}
              className="input"
            />
          </label>
        )}
        <label className="block">
          <span className="sr-only">Subject</span>
          <input
            type="text"
            required
            maxLength={200}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="input"
          />
        </label>
        <label className="block">
          <span className="sr-only">Message</span>
          <textarea
            required
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Message"
            className="input"
          />
        </label>
        <AttachFiles files={files} onChange={setFiles} disabled={sending} />
        {error && <p className="text-[13px] text-error">{error}</p>}
        <button
          type="submit"
          disabled={sending || !canSend}
          className="btn btn-primary disabled:opacity-50"
        >
          <Mail size={12} />
          {sending ? 'Sending…' : 'Send email'}
        </button>
      </form>
      {!hideHistory && <div className="space-y-3">
        {items.map((row) => (
          <div key={row.id} className="text-xs">
            <p className="font-medium text-slate-700 dark:text-slate-200">
              {row.direction === 'inbound' ? 'Inbound · ' : ''}
              {row.subject}
            </p>
            {row.cc_emails?.length > 0 && (
              <p className="text-slate-500 mt-0.5">{t('Cc')}: {row.cc_emails.join(', ')}</p>
            )}
            <p className="text-slate-500 mt-0.5 whitespace-pre-wrap">{row.body}</p>
            <div className="flex items-center justify-between mt-1 text-slate-400">
              <span>
                {row.status}
                {row.from_email ? ` · ${row.from_email}` : ''}
              </span>
              <span>
                {row.created_at
                  ? (() => {
                      const date = parseServerTime(row.created_at);
                      return date ? formatDistanceToNow(date, { addSuffix: true }) : row.created_at;
                    })()
                  : ''}
              </span>
            </div>
          </div>
        ))}
        {items.length === 0 && (
          <p className="text-xs text-slate-400 text-center py-2">No emails logged yet.</p>
        )}
      </div>}
    </div>
  );
}
