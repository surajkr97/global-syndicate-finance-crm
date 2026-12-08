'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { PublicPage, Sheet, FormField, Notice } from '../../../components/public/PublicParts';

export default function PublicLeadFormPage() {
  const { slug } = useParams();
  const [status, setStatus] = useState('loading');
  const [meta, setMeta] = useState({ headline: '', company_name: '' });
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    company: '',
    service_type: '',
    notes: '',
    website: '',
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
      const res = await fetch(`/api/public/forms/${slug}`);
        if (!res.ok) {
          if (!cancelled) setStatus('error');
          return;
        }
        const data = await res.json();
        if (!cancelled) {
          setMeta({ headline: data.headline || 'Get a quote', company_name: data.company_name || '' });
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
      const res = await fetch(`/api/public/forms/${slug}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (res.status === 429) {
        setError('Too many attempts from this device. Wait ten minutes and try again.');
        return;
      }
      if (res.status === 400) {
        setError('Please enter your name and a phone number or email.');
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
    <PublicPage width="max-w-md" label="Enquiry">
      <Sheet className="p-6 sm:p-8">
        {status === 'loading' && <p className="text-sm text-muted">Loading the form...</p>}
        {status === 'error' && <Notice tone="error" title="This form is not available">The link may be wrong, or the form has stopped taking enquiries. Ask the sender for a current link.</Notice>}
        {status === 'success' && <Notice title="Thank you">We have your details and will contact you soon.</Notice>}
        {status === 'form' && (
          <form onSubmit={onSubmit} className="space-y-4 relative">
            <div>
              <h1 className="text-xl font-semibold text-primary">{meta.headline}</h1>
              {meta.company_name && <p className="mt-1 text-sm text-secondary">{meta.company_name}</p>}
            </div>
            <FormField label="Your name">
              <input name="name" value={form.name} onChange={onChange} autoComplete="name" required className="input" />
            </FormField>
            <FormField label="Phone number" help="Add a phone number or an email so we can reach you.">
              <input name="phone" value={form.phone} onChange={onChange} type="tel" autoComplete="tel" className="input" />
            </FormField>
            <FormField label="Email">
              <input name="email" value={form.email} onChange={onChange} type="email" autoComplete="email" className="input" />
            </FormField>
            <FormField label="Company">
              <input name="company" value={form.company} onChange={onChange} className="input" />
            </FormField>
            <FormField label="What do you need?">
              <input name="service_type" value={form.service_type} onChange={onChange} className="input" />
            </FormField>
            <FormField label="Anything else we should know">
              <textarea name="notes" value={form.notes} onChange={onChange} rows={3} className="input" />
            </FormField>
            <div className="hidden" aria-hidden="true">
              <input name="website" value={form.website} onChange={onChange} tabIndex={-1} autoComplete="off" />
            </div>
            {error && <p role="alert" className="text-sm text-error">{error}</p>}
            <button type="submit" className="btn btn-primary w-full">Send enquiry</button>
          </form>
        )}
      </Sheet>
    </PublicPage>
  );
}
