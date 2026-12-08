'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { PublicPage, Sheet, FormField, Notice } from '../../../components/public/PublicParts';

export default function PublicBookingPage() {
  const { slug } = useParams();
  const [status, setStatus] = useState('loading');
  const [meta, setMeta] = useState({ headline: '', company_name: '', host_name: '', duration_minutes: 60 });
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    email: '',
    starts_at: '',
    website: '',
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/public/book/${slug}`);
        if (!res.ok) {
          if (!cancelled) setStatus('error');
          return;
        }
        const data = await res.json();
        if (!cancelled) {
          setMeta({
            headline: data.headline || 'Book a meeting',
            company_name: data.company_name || '',
            host_name: data.host_name || '',
            duration_minutes: data.duration_minutes || 60,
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
    const local = form.starts_at ? new Date(form.starts_at) : null;
    if (!local || Number.isNaN(local.getTime())) {
      setError('Please pick a date and time.');
      return;
    }
    try {
      const res = await fetch(`/api/public/book/${slug}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          starts_at: local.toISOString(),
          website: form.website,
        }),
      });
      if (res.status === 429) {
        setError('Too many attempts from this device. Wait ten minutes and try again.');
        return;
      }
      if (res.status === 400) {
        setError('Please enter your name, email, and a future time.');
        return;
      }
      if (!res.ok) {
        setError('We could not book this. Check your connection and try again.');
        return;
      }
      setStatus('success');
    } catch {
      setError('We could not book this. Check your connection and try again.');
    }
  };

  return (
    <PublicPage width="max-w-md" label="Book a meeting">
      <Sheet className="p-6 sm:p-8">
        {status === 'loading' && <p className="text-sm text-muted">Loading the booking page...</p>}
        {status === 'error' && <Notice tone="error" title="This booking page is not available">The link may be wrong or switched off. Ask the sender for a current link.</Notice>}
        {status === 'success' && <Notice title="Your meeting is booked">We have your request and will confirm the time by email.</Notice>}
        {status === 'form' && (
          <form onSubmit={onSubmit} className="space-y-4 relative">
            <div>
              <h1 className="text-xl font-semibold text-primary">{meta.headline}</h1>
              <p className="mt-1 text-sm text-secondary">{[meta.company_name, meta.host_name, `${meta.duration_minutes} minutes`].filter(Boolean).join(', ')}</p>
            </div>
            <FormField label="Your name">
              <input name="name" value={form.name} onChange={onChange} autoComplete="name" required className="input" />
            </FormField>
            <FormField label="Email">
              <input name="email" value={form.email} onChange={onChange} type="email" autoComplete="email" required className="input" />
            </FormField>
            <FormField label="Date and time">
              <input name="starts_at" value={form.starts_at} onChange={onChange} type="datetime-local" required className="input" />
            </FormField>
            <div className="hidden" aria-hidden="true">
              <input name="website" value={form.website} onChange={onChange} tabIndex={-1} autoComplete="off" />
            </div>
            {error && <p role="alert" className="text-sm text-error">{error}</p>}
            <button type="submit" className="btn btn-primary w-full">Book meeting</button>
          </form>
        )}
      </Sheet>
    </PublicPage>
  );
}
