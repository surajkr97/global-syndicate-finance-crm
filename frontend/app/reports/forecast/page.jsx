'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useT } from '@/contexts/LocaleContext';
import { inr } from '../../../components/dashboard/format';
import PageHead, { LoadingBlock } from '../../../components/insights/PageHead';
import api from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';

const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

function currentUtcPeriod() {
  const now = new Date();
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
}

function formatMoney(value) {
  const n = Number(value);
  if (Number.isNaN(n)) return value ?? '—';
  return inr(n);
}

function formatPct(value) {
  if (value == null) return '—';
  return `${Math.round(value * 100)}%`;
}

function parseError(err, fallback) {
  const detail = err.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
}

export default function ForecastReportPage() {
  const t = useT();
  const { user } = useAuth();
  const canEditQuota = ['admin', 'md', 'manager'].includes(user?.role);

  const [period, setPeriod] = useState(currentUtcPeriod);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [savingUserId, setSavingUserId] = useState(null);
  const [drafts, setDrafts] = useState({});

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/forecasting/report', {
        params: { year: period.year, month: period.month },
      });
      const items = res.data.items || [];
      setRows(items);
      const nextDrafts = {};
      items.forEach((row) => {
        nextDrafts[row.user_id] = row.quota ?? '0.00';
      });
      setDrafts(nextDrafts);
    } catch (err) {
      setRows([]);
      setError(parseError(err, 'The forecast could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [period.year, period.month]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const saveQuota = async (row) => {
    if (!canEditQuota) return;
    const raw = drafts[row.user_id];
    const amount = String(raw ?? '').trim();
    if (!amount || Number.isNaN(Number(amount)) || Number(amount) < 0) {
      setError('The target must be a number, zero or more.');
      return;
    }
    setSavingUserId(row.user_id);
    setError(null);
    try {
      await api.put('/forecasting/quotas', {
        user_id: row.user_id,
        year: period.year,
        month: period.month,
        amount,
      });
      await loadReport();
    } catch (err) {
      setError(parseError(err, 'The target could not be saved.'));
    } finally {
      setSavingUserId(null);
    }
  };

  const yearOptions = [];
  const baseYear = currentUtcPeriod().year;
  for (let y = baseYear - 2; y <= baseYear + 1; y += 1) {
    yearOptions.push(y);
  }

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
      <PageHead title={t('Forecast')} subtitle={t('Each person\'s monthly target against deals won and deals likely to close')} />

      <div className="page-body space-y-5">
        {error && (
          <div className="flex items-center justify-between rounded-md border border-error/30 bg-error/10 px-4 py-3" role="alert">
            <p className="text-[14px] text-error">{t(error)}</p>
            <button type="button" onClick={loadReport} className="text-[14px] font-medium text-error underline">{t('Try again')}</button>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-4">
          <label className="block text-[13px] text-muted">
            {t('Year')}
            <select
              value={period.year}
              onChange={(e) => setPeriod((p) => ({ ...p, year: Number(e.target.value) }))}
              className="input mt-1 block w-28"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
          <label className="block text-[13px] text-muted">
            {t('Month')}
            <select
              value={period.month}
              onChange={(e) => setPeriod((p) => ({ ...p, month: Number(e.target.value) }))}
              className="input mt-1 block w-40"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>{t(m.label)}</option>
              ))}
            </select>
          </label>
          <p className="pb-2 text-[13px] text-muted">{t('Months run on UTC dates.')}</p>
        </div>

        {loading ? (
          <LoadingBlock rows={4} />
        ) : rows.length === 0 ? (
          <div className="panel px-6 py-12 text-center">
            <p className="text-[15px] font-medium text-primary">{t('No one to show for this month')}</p>
            <p className="mt-1 text-[14px] text-muted">{t('People in your team appear here once they have a target.')}</p>
          </div>
        ) : (
          <section className="panel">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[14px]">
                <thead>
                  <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                    <th className="h-10 pl-5 pr-3 font-normal">{t('Employee')}</th>
                    <th className="px-3 text-right font-normal">{t('Monthly target')}</th>
                    <th className="px-3 text-right font-normal">{t('Won so far')}</th>
                    <th className="px-3 text-right font-normal">{t('Likely to close')}</th>
                    <th className="px-3 text-right font-normal">{t('Target met')}</th>
                    <th className="pl-3 pr-5 text-right font-normal">{t('Target met if likely deals close')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {rows.map((row) => (
                    <tr key={row.user_id} className="h-[52px]">
                      <td className="pl-5 pr-3">
                        <p className="font-medium text-primary">{row.full_name}</p>
                        <p className="text-[13px] text-muted">{row.email}</p>
                      </td>
                      <td className="px-3 text-right">
                        {canEditQuota ? (
                          <div className="flex items-center justify-end gap-2">
                            {savingUserId === row.user_id && <Loader2 size={14} className="animate-spin text-muted" aria-hidden="true" />}
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={drafts[row.user_id] ?? ''}
                              onChange={(e) => setDrafts((d) => ({ ...d, [row.user_id]: e.target.value }))}
                              onBlur={() => saveQuota(row)}
                              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                              disabled={savingUserId === row.user_id}
                              className="input h-9 w-32 text-right tabular-nums"
                              aria-label={`Quota for ${row.full_name}`}
                            />
                          </div>
                        ) : (
                          <span className="font-medium tabular-nums">{formatMoney(row.quota)}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 text-right text-primary tabular-nums">{formatMoney(row.closed_won)}</td>
                      <td className="whitespace-nowrap px-3 text-right text-secondary tabular-nums">{formatMoney(row.open_weighted)}</td>
                      <td className="px-3 text-right text-primary tabular-nums">{formatPct(row.closed_pct)}</td>
                      <td className="pl-3 pr-5 text-right text-secondary tabular-nums">{formatPct(row.pipeline_pct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
