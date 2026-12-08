'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { PublicPage, Sheet, FormField, Notice } from '../../../components/public/PublicParts';

export default function WebsiteWidgetPage() {
  const { slug } = useParams();
  const [status, setStatus] = useState('loading');
  const [meta, setMeta] = useState({ headline: '', company_name: '' });
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', email: '', message: '', website: '' });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/public/widget/${slug}`);
        if (!res.ok) {
          if (!cancelled) setStatus('error');
          return;
        }
        const data = await res.json();
        if (!cancelled) {
          setMeta({
            headline: data.headline || 'How can we help?',
            company_name: data.company_name || '',
          });
          setStatus('form');
        }
      } catch {
        if (!cancelled) setStatus('error');
      }
    }
    if (slug) load();
    return () => { cancelled = true; };
  }, [slug]);

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`/api/public/widget/${slug}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (res.status === 429) {
        setError('Too many attempts from this device. Wait ten minutes and try again.');
        return;
      }
      if (res.status === 400) {
        setError('Enter your name and a phone number or email.');
        return;
      }
      if (!res.ok) {
        setError('We could not send this. Check your connection and try again.');
        return;
      }
      setStatus('success');
    } catch {
      setError('We could not send this. Check your connection and try again.');
    }
  };

  return (
    <PublicPage width="max-w-md" compact>
      <Sheet className="p-6 sm:p-8">
        {status === 'loading' && <p className="text-sm text-muted">Loading...</p>}
        {status === 'error' && <Notice tone="error" title="This chat form is not available">It is not taking messages right now. Please contact the company another way.</Notice>}
        {status === 'success' && <Notice title="Thank you">We received your message and will reply soon.</Notice>}
        {status === 'form' && (
          <form onSubmit={onSubmit} className="space-y-4 relative">
            <div>
              <h1 className="text-xl font-semibold text-primary">{meta.headline}</h1>
              {meta.company_name && <p className="mt-1 text-sm text-secondary">{meta.company_name}</p>}
            </div>
            <FormField label="Your name">
              <input name="name" value={form.name} onChange={onChange} required className="input" />
            </FormField>
            <FormField label="Phone number" help="Add a phone number or an email so we can reply.">
              <input name="phone" value={form.phone} onChange={onChange} type="tel" className="input" />
            </FormField>
            <FormField label="Email">
              <input name="email" value={form.email} onChange={onChange} type="email" className="input" />
            </FormField>
            <FormField label="Message">
              <textarea name="message" value={form.message} onChange={onChange} rows={3} className="input" />
            </FormField>
            <div className="hidden" aria-hidden="true">
              <input name="website" value={form.website} onChange={onChange} tabIndex={-1} autoComplete="off" />
            </div>
            {error && <p role="alert" className="text-sm text-error">{error}</p>}
            <button type="submit" className="btn btn-primary w-full">Send message</button>
          </form>
        )}
      </Sheet>
    </PublicPage>
  );
}
