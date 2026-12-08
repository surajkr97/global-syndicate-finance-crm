'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { PublicPage, Sheet } from '../../../../components/public/PublicParts';

export default function StubPayPage() {
  const { token } = useParams();
  const [status, setStatus] = useState('ready');
  const [error, setError] = useState(null);

  const complete = async () => {
    setStatus('busy');
    setError(null);
    try {
      const res = await fetch(`/api/portal/pay-stub/${token}`, { method: 'POST' });
      if (!res.ok) {
        setStatus('error');
        const data = await res.json().catch(() => ({}));
        setError(typeof data.detail === 'string' ? data.detail : 'Payment could not be completed');
        return;
      }
      setStatus('done');
    } catch {
      setStatus('error');
      setError('Payment could not be completed');
    }
  };

  return (
    <PublicPage width="max-w-md" label="Payment">
      <Sheet className="p-6 sm:p-8 space-y-4">
        <h1 className="text-xl font-semibold text-primary">Test payment</h1>
        <p className="text-sm text-secondary">
          Online payments are not set up yet. Confirm below to mark this invoice as paid in the CRM.
        </p>
        {status === 'done' && (
          <p role="status" className="text-sm text-success">Payment recorded. You can close this page.</p>
        )}
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        {status !== 'done' && (
          <button type="button" onClick={complete} disabled={status === 'busy'} className="btn btn-primary w-full disabled:opacity-50">
            {status === 'busy' ? 'Recording...' : 'Complete test payment'}
          </button>
        )}
      </Sheet>
    </PublicPage>
  );
}
