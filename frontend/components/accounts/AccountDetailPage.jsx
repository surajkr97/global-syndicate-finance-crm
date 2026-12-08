'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';
import { LoadingBlock } from '../insights/PageHead';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { accountsHomePath, clientsHomePath } from '../../lib/leadsPaths';

export default function AccountDetailPage() {
    const t = useT();
    const params = useParams();
    const pathname = usePathname();
    const router = useRouter();
    const basePath = accountsHomePath(pathname);
    const clientBase = clientsHomePath(pathname);
    const [account, setAccount] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const [enriching, setEnriching] = useState(false);
    const { user } = useAuth();
    const canEdit = ['manager', 'md', 'admin'].includes(user?.role);

    const load = async () => {
        if (!params?.id) return;
        try {
            const res = await api.get(`/accounts/${params.id}`);
            setAccount(res.data);
            setName(res.data.name || '');
            setError(null);
        } catch (err) {
            setError(err.response?.status === 404 ? 'Account not found' : 'The account could not be loaded.');
            setAccount(null);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
    }, [params?.id]);

    const save = async (e) => {
        e.preventDefault();
        if (!canEdit) return;
        setSaving(true);
        try {
            await api.patch(`/accounts/${params.id}`, { name: name.trim() });
            await load();
        } catch (err) {
            const detail = err.response?.data?.detail;
            alert(typeof detail === 'string' ? detail : 'The account could not be saved.');
        } finally {
            setSaving(false);
        }
    };

    const enrich = async () => {
        setEnriching(true);
        try {
            await api.post(`/accounts/${params.id}/enrich`);
            await load();
        } catch (err) {
            const detail = err.response?.data?.detail;
            alert(typeof detail === 'string' ? detail : 'Details could not be filled in.');
        } finally {
            setEnriching(false);
        }
    };

    const remove = async () => {
        if (!window.confirm('Delete this account? Unlink its people first.')) return;
        try {
            await api.delete(`/accounts/${params.id}`);
            router.push(basePath);
        } catch (err) {
            const detail = err.response?.data?.detail;
            alert(typeof detail === 'string' ? detail : 'The account could not be deleted.');
        }
    };

    if (loading) {
        return <div className="min-h-full bg-page pt-6"><LoadingBlock rows={3} /></div>;
    }

    if (error || !account) {
        return (
            <div className="min-h-full bg-page px-6 py-10">
                <div className="panel max-w-xl px-6 py-8">
                    <h2 className="text-[17px] font-semibold text-primary">{t(error || 'Account not found')}</h2>
                    <Link href={basePath} className="btn btn-secondary mt-5">{t('Back to accounts')}</Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-full bg-page pb-10">
            <div className="page-header">
                <div className="min-w-0">
                    <Link href={basePath} className="-ml-1 mb-2 inline-flex items-center gap-1.5 rounded px-1 text-[13px] text-muted hover:text-primary">
                        <ArrowLeft size={14} aria-hidden="true" /> {t('Back to accounts')}
                    </Link>
                    <h1 className="page-title">{account.name}</h1>
                    {(account.industry || account.website) && (
                        <p className="page-subtitle">{[account.industry, account.website].filter(Boolean).join(', ')}</p>
                    )}
                </div>
            </div>

            <div className="page-body grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                <section className="panel">
                    <div className="panel-head">
                        <h2 className="text-[16px] font-semibold text-primary">{t('People linked to this account')}</h2>
                        <span className="text-[13px] text-muted tabular-nums">{(account.contacts || []).length}</span>
                    </div>
                    {(account.contacts || []).length === 0 ? (
                        <p className="px-5 py-10 text-[14px] text-muted">{t('No clients are linked yet. Open a client and choose this account.')}</p>
                    ) : (
                        <ul className="divide-y divide-border-subtle">
                            {account.contacts.map((c) => (
                                <li key={c.id} className="flex items-baseline justify-between gap-4 px-5 py-3">
                                    <Link href={`${clientBase}/${c.id}`} className="text-[14px] font-medium text-primary hover:text-accent hover:underline">{c.name}</Link>
                                    {c.email && <span className="text-[13px] text-muted">{c.email}</span>}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="panel">
                    <div className="panel-head"><h2 className="text-[16px] font-semibold text-primary">{t('Account details')}</h2></div>
                    <form onSubmit={save} className="space-y-4 px-5 py-4">
                        <div>
                            <label htmlFor="account-name" className="mb-1 block text-[13px] text-muted">{t('Company name')}</label>
                            <div className="flex gap-2">
                                <input id="account-name" value={name} onChange={(e) => setName(e.target.value)} readOnly={!canEdit} className="input flex-1" />
                                {canEdit && (
                                    <button type="submit" disabled={saving} className="btn btn-primary disabled:opacity-50">{saving ? t('Saving') : t('Save')}</button>
                                )}
                            </div>
                        </div>
                        {account.linkedin_url && (
                            <a href={account.linkedin_url} className="block break-all text-[14px] text-accent hover:underline" target="_blank" rel="noreferrer">{account.linkedin_url}</a>
                        )}
                        {canEdit && (
                            <div className="flex items-center justify-between border-t border-border-subtle pt-4">
                                <button type="button" onClick={enrich} disabled={enriching} className="btn btn-secondary disabled:opacity-50">
                                    {enriching ? t('Filling') : t('Fill in details')}
                                </button>
                                <button type="button" onClick={remove} className="text-[14px] text-error hover:underline">{t('Delete account')}</button>
                            </div>
                        )}
                    </form>
                </section>
            </div>
        </div>
    );
}
