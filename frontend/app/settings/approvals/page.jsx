'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import api from '../../../services/api';

function canManage(user) {
  const role = user?.role;
  return role === 'admin' || role === 'md';
}

export default function ApprovalSettingsPage() {
  const { user } = useAuth();
  const allowed = canManage(user);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dealThreshold, setDealThreshold] = useState('');
  const [discountThreshold, setDiscountThreshold] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/settings/approvals');
      setDealThreshold(res.data.deal_approval_amount_threshold ?? '');
      setDiscountThreshold(
        res.data.discount_approval_percent_threshold != null
          ? String(res.data.discount_approval_percent_threshold)
          : ''
      );
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not load approval settings.');
    } finally {
      setLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await api.put('/settings/approvals', {
        deal_approval_amount_threshold: dealThreshold === '' ? null : dealThreshold,
        discount_approval_percent_threshold: discountThreshold === '' ? null : Number(discountThreshold),
      });
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (!allowed) {
    return (
      <div className="p-8 text-sm text-slate-500">Admin or MD access required.</div>
    );
  }

  return (
    <div className="min-h-full bg-page pb-10">
      <header className="page-header">
        <div>
          <Link href="/settings" className="mb-1 inline-block text-[13px] text-muted hover:text-primary">Settings</Link>
          <h1 className="page-title">Deal & discount approvals</h1>
          <p className="page-subtitle">
            Large deals and deep quote discounts require admin/MD approval before close or accept.
          </p>
        </div>
      </header>

      <div className="page-body max-w-4xl space-y-6">
        {loading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : (
          <div className="panel p-5 space-y-4">
            {error && <p className="text-sm text-error">{error}</p>}
            <label className="block">
              <span className="block text-[13px] font-medium text-primary mb-1">Deal amount threshold (₹)</span>
              <input
                type="number"
                min={0}
                value={dealThreshold}
                onChange={(e) => setDealThreshold(e.target.value)}
                placeholder="Leave empty to disable"
                className="input w-full"
              />
            </label>
            <label className="block">
              <span className="block text-[13px] font-medium text-primary mb-1">Max discount off list (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={discountThreshold}
                onChange={(e) => setDiscountThreshold(e.target.value)}
                placeholder="Leave empty to disable"
                className="input w-full"
              />
            </label>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="btn btn-primary disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save thresholds'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
