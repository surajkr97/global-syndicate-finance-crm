'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Store } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotification } from '../../../contexts/NotificationContext';
import api from '../../../services/api';

function canManage(user) {
  const role = user?.role;
  return role === 'admin' || role === 'md';
}

function formatError(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (!detail) return fallback;
  return typeof detail === 'object' ? JSON.stringify(detail) : detail;
}

export default function MarketplaceSettingsPage() {
  const { user } = useAuth();
  const { showToast } = useNotification();
  const allowed = canManage(user);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [apps, setApps] = useState([]);
  const [busySlug, setBusySlug] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/marketplace/apps');
      setApps((res.data.apps || []).filter((app) => app.slug !== 'webhooks'));
    } catch (err) {
      setError(formatError(err, 'Could not load marketplace.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const install = async (slug) => {
    setBusySlug(slug);
    try {
      await api.post(`/marketplace/apps/${slug}/install`);
      showToast('Installed', 'success');
      await load();
    } catch (err) {
      showToast(formatError(err, 'Could not install.'), 'error');
    } finally {
      setBusySlug('');
    }
  };

  const uninstall = async (slug) => {
    setBusySlug(slug);
    try {
      await api.delete(`/marketplace/apps/${slug}`);
      showToast('Uninstalled', 'success');
      await load();
    } catch (err) {
      showToast(formatError(err, 'Could not uninstall.'), 'error');
    } finally {
      setBusySlug('');
    }
  };

  return (
    <div className="min-h-full bg-page pb-10">
      <header className="page-header">
        <div>
          <Link href="/settings" className="mb-1 inline-block text-[13px] text-muted hover:text-primary">Settings</Link>
          <h1 className="page-title">Marketplace</h1>
          <p className="page-subtitle">
            First-party apps only. Installing bookmarks a feature we already ship — there is no third-party store.
          </p>
        </div>
      </header>

      <div className="page-body max-w-4xl space-y-6">
        {error && (
          <div className="text-sm text-error">{error}</div>
        )}
        {loading ? (
          <div className="text-sm text-slate-500">Loading…</div>
        ) : apps.length === 0 ? (
          <p className="text-sm text-slate-500">No apps in the catalog.</p>
        ) : (
          apps.map((app) => {
            const installed = app.status === 'installed';
            const busy = busySlug === app.slug;
            return (
              <div
                key={app.slug}
                className="panel p-5 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {app.name}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {app.summary}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {installed ? 'Installed' : app.status === 'uninstalled' ? 'Uninstalled' : 'Not installed'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={app.settings_href}
                    className="btn btn-secondary"
                  >
                    Open settings
                  </Link>
                  {allowed && !installed && (
                    <button
                      type="button"
                      onClick={() => install(app.slug)}
                      disabled={busy}
                      className="btn btn-primary disabled:opacity-50"
                    >
                      Install
                    </button>
                  )}
                  {allowed && installed && (
                    <button
                      type="button"
                      onClick={() => uninstall(app.slug)}
                      disabled={busy}
                      className="btn btn-secondary disabled:opacity-50"
                    >
                      Uninstall
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
