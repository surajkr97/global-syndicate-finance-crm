'use client';

import { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { clientsHomePath } from '../../lib/leadsPaths';
import Link from 'next/link';
import { ChevronRight, Upload, Undo2 } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';
import { LoadingBlock } from '../insights/PageHead';
import api from '../../services/api';
import CsvImportModal, { useImportUndo } from '../shared/CsvImportModal';

export default function ClientsPage() {
    const t = useT();
    const pathname = usePathname();
    const router = useRouter();
    const isManager = pathname?.startsWith('/manager');
    const basePath = clientsHomePath(pathname);

    const [clients, setClients] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [importOpen, setImportOpen] = useState(false);

    const fetchClients = async () => {
        try {
            setLoading(true);
            const res = await api.get('/clients');
            const raw = res.data?.items ?? res.data;
            setClients(Array.isArray(raw) ? raw : []);
        } catch (err) {
            console.error('Failed to fetch clients:', err);
            setError('Clients could not be loaded.');
        } finally {
            setLoading(false);
        }
    };

    const { canUndo, undo, undoing, refreshBatch } = useImportUndo('client', fetchClients);

    useEffect(() => {
        fetchClients();
    }, []);

    if (loading) {
        return (
            <div className="min-h-full bg-page">
                <div className="page-header"><div><h1 className="page-title">{t('Clients')}</h1></div></div>
                <LoadingBlock />
            </div>
        );
    }

    return (
        <div className="bg-page min-h-full">
            <div className="page-header">
                <div>
                    <h1 className="page-title">{t('Clients')}</h1>
                    <p className="page-subtitle">
                        {isManager ? t('Clients of your team') : t('Leads you have won, and the work for them')}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    {canUndo && (
                        <button type="button" onClick={undo} disabled={undoing} className="btn btn-secondary disabled:opacity-50">
                            <Undo2 size={14} aria-hidden="true" /> {t('Undo last import')}
                        </button>
                    )}
                    <button type="button" onClick={() => setImportOpen(true)} className="btn btn-primary">
                        <Upload size={14} aria-hidden="true" /> {t('Import CSV')}
                    </button>
                </div>
            </div>

            <div className="page-body">
                {error && (
                    <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-md border border-error/30 bg-error/10 px-4 py-3 text-[14px] text-error">
                        <span>{t(error)}</span>
                        <button type="button" onClick={fetchClients} className="font-medium underline">{t('Try again')}</button>
                    </div>
                )}

                {clients.length === 0 ? (
                    <div className="panel px-6 py-14 text-center">
                        <p className="text-[15px] font-medium text-primary">No clients yet</p>
                        <p className="mt-1 text-[14px] text-muted">{t('A lead becomes a client when you convert it.')}</p>
                    </div>
                ) : (
                    <section className="panel">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-[14px]">
                                <thead>
                                    <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                        <th className="h-10 pl-5 pr-3 font-normal">{t('Client')}</th>
                                        <th className="px-3 font-normal">{t('Company')}</th>
                                        <th className="px-3 font-normal">{t('Email')}</th>
                                        <th className="px-3 font-normal">{t('Owner')}</th>
                                        <th className="px-3 font-normal">{t('Client since')}</th>
                                        <th className="w-10 pr-5"><span className="sr-only">{t('Open')}</span></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-subtle">
                                    {clients.map((client) => (
                                        <tr key={client.id} onClick={() => router.push(`${basePath}/${client.id}`)} className="group h-[52px] cursor-pointer hover:bg-surface-elevated">
                                            <td className="pl-5 pr-3 font-medium text-primary">
                                                <Link href={`${basePath}/${client.id}`} onClick={(e) => e.stopPropagation()} className="hover:text-accent hover:underline">{client.name}</Link>
                                            </td>
                                            <td className="px-3 text-secondary">{client.account_name || client.company || '—'}</td>
                                            <td className="px-3 text-secondary">{client.email || '—'}</td>
                                            <td className="px-3 text-secondary">{client.assigned_to_name || '—'}</td>
                                            <td className="whitespace-nowrap px-3 text-secondary tabular-nums">{client.created_at || '—'}</td>
                                            <td className="pr-5 text-right"><ChevronRight size={16} className="inline-block text-muted group-hover:text-accent" aria-hidden="true" /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

                <p className="mt-4 text-[13px] text-muted">
                    {clients.length} client{clients.length !== 1 ? 's' : ''}
                </p>
            </div>
            <CsvImportModal
                entity="clients"
                isOpen={importOpen}
                onClose={() => setImportOpen(false)}
                onRefresh={() => { fetchClients(); refreshBatch(); }}
            />
        </div>
    );
}
