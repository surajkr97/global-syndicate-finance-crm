'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter, usePathname } from 'next/navigation';
import api from '../../services/api';
import { ArrowLeft, Building2, Phone, User, Mail } from 'lucide-react';
import Menu from '../ui/Menu';
import { useT } from '../../contexts/LocaleContext';
import { inr } from '../dashboard/format';
import TaskModal from '../leads/TaskModal';
import NoteModal from '../leads/NoteModal';
import CreateOrderModal from '../shared/CreateOrderModal';
import ClientGstinField from './ClientGstinField';
import ClientAccountField from './ClientAccountField';
import DocumentsList from '../documents/DocumentsList';
import ActivityFeed from '../activity/ActivityFeed';
import MeetingCallPanel from '../activity/MeetingCallPanel';
import LeadEmailPanel from '../leads/LeadEmailPanel';
import ClientCasesPanel from './ClientCasesPanel';
import { clientsHomePath, invoicesHomePath } from '../../lib/leadsPaths';
import { useAuth } from '../../contexts/AuthContext';
import ChurnBadge from '../ChurnBadge';

export default function ClientDetailPage() {
    const t = useT();
    const params = useParams();
    const router = useRouter();
    const pathname = usePathname();
    const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
    const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
    const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
    const [client, setClient] = useState(null);
    const [loading, setLoading] = useState(true);
    const { user } = useAuth();
    const canPrivacy = user?.role === 'admin' || user?.role === 'md';

    const isMD = pathname?.startsWith('/md');
    const isManager = pathname?.startsWith('/manager');
    const basePath = clientsHomePath(pathname);

    const fetchClientData = async () => {
        if (!params?.id) return;
        try {
            const res = await api.get(`/clients/${params.id}`);
            const data = res.data;
            const clientData = {
                id: data.id,
                name: data.name,
                title: '',
                company: data.company || '',
                status: 'Active',
                email: data.email || '',
                phone: data.phone || '',
                address: data.address || '',
                gstin: data.gstin || '',
                account_id: data.account_id || null,
                account_name: data.account_name || '',
                industry: '',
                source: '',
                internal_id: `CLI-${data.id}`,
                since: data.created_at || '',
                owner: data.assigned_to_name || 'Unassigned',
                tasks: data.tasks || [],
                notes: data.notes || [],
                invoices: data.invoices || [],
                permissions: isMD
                    ? { canEdit: true, canAddNote: true, canCreateTask: true }
                    : isManager
                        ? { canEdit: false, canAddNote: false, canCreateTask: false }
                        : { canEdit: true, canAddNote: true, canCreateTask: true }
            };
            setClient(clientData);
        } catch (err) {
            console.error(`Failed to fetch client ${params.id}:`, err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchClientData();
    }, [params, isManager]);

    const handleExportClient = async () => {
        try {
            const res = await api.get(`/privacy/export/clients/${params.id}`);
            const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `client-${params.id}-export.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            alert(err.response?.data?.detail || 'Could not export client');
        }
    };

    const handleEraseClient = async () => {
        if (!window.confirm('Erase personal data on this contact? Invoices are kept. This cannot be undone.')) return;
        try {
            await api.post(`/privacy/erase/clients/${params.id}`);
            fetchClientData();
        } catch (err) {
            alert(err.response?.data?.detail || 'Could not erase client');
        }
    };

    const handleAddNote = () => {
        setIsNoteModalOpen(true);
    };

    const handleCreateTask = () => {
        setIsTaskModalOpen(true);
    };

    if (loading) {
        return (
            <div className="min-h-full bg-page px-6 py-10" role="status">
                <div className="panel max-w-xl animate-pulse px-5 py-8 text-[14px] text-muted">{t('Loading client')}</div>
            </div>
        );
    }

    if (!client) {
        return (
            <div className="min-h-full bg-page px-6 py-10">
                <div className="panel max-w-xl px-6 py-8">
                    <h2 className="text-[17px] font-semibold text-primary">{t('Client not found')}</h2>
                    <p className="mt-1 text-[14px] text-muted">{t('This client does not exist, or you cannot see it.')}</p>
                    <Link href={basePath} className="btn btn-primary mt-5">{t('Back to clients')}</Link>
                </div>
            </div>
        );
    }

    const tasks = client.tasks || [];
    const notes = client.notes || [];
    const invoices = client.invoices || [];
    const sumOf = (pred) => invoices.filter(pred).reduce((s, i) => s + (Number(i.total) || 0), 0);
    const billed = sumOf((i) => i.status !== 'Draft' && i.status !== 'Rejected');
    const paid = sumOf((i) => i.status === 'Paid');
    const waiting = billed - paid;
    const statusBadge = (status) => (status === 'Paid' ? 'badge-success' : status === 'Rejected' ? 'badge-error' : status === 'Draft' ? 'badge-neutral' : 'badge-warning');

    const moreItems = canPrivacy ? [
        { label: t('Export data'), onClick: handleExportClient },
        { label: t('Erase personal data'), onClick: handleEraseClient, danger: true },
    ] : [];

    const facts = [
        [t('Phone'), client.phone],
        [t('Email'), client.email ? <a href={`mailto:${client.email}`} className="break-all text-accent hover:underline">{client.email}</a> : null],
        [t('Address'), client.address],
        [t('Company'), client.company],
        [t('Account manager'), client.owner],
        [t('Client since'), client.since],
        [t('Client number'), client.internal_id],
    ].filter(([, v]) => v);

    return (
        <div className="min-h-full bg-page pb-12">
            <header className="border-b border-border bg-surface">
                <div className="max-w-[90rem] px-6 pb-5 pt-4">
                    <Link href={basePath} className="-ml-1 mb-3 inline-flex items-center gap-1.5 rounded px-1 text-[13px] text-muted hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                        <ArrowLeft size={14} aria-hidden="true" /> {t('Back to clients')}
                    </Link>
                    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <h1 className="text-[30px] font-semibold leading-[1.1] text-primary" style={{ fontStretch: '90%', letterSpacing: '-0.015em' }}>{client.name}</h1>
                                <span className="badge badge-success">{t('Client')}</span>
                                <ChurnBadge id={params.id} />
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] text-secondary">
                                {client.company && <span className="inline-flex items-center gap-1.5"><Building2 size={14} className="text-muted" aria-hidden="true" /> {client.company}</span>}
                                {client.phone && <span className="inline-flex items-center gap-1.5 tabular-nums"><Phone size={14} className="text-muted" aria-hidden="true" /> {client.phone}</span>}
                                {client.email && <span className="inline-flex items-center gap-1.5"><Mail size={14} className="text-muted" aria-hidden="true" /> {client.email}</span>}
                                <span className="inline-flex items-center gap-1.5"><User size={14} className="text-muted" aria-hidden="true" /> {client.owner}</span>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {client.permissions?.canCreateTask && (
                                <button onClick={() => setIsOrderModalOpen(true)} className="btn btn-primary">{t('Create Order')}</button>
                            )}
                            {pathname?.startsWith('/sales') && (
                                <Link href={`/sales/quotes/new?client_id=${client.id}`} className="btn btn-secondary">{t('Quotation')}</Link>
                            )}
                            {client.permissions?.canCreateTask && (
                                <button onClick={handleCreateTask} className="btn btn-secondary">{t('Add task')}</button>
                            )}
                            {client.permissions?.canAddNote && (
                                <button onClick={handleAddNote} className="btn btn-secondary">{t('Add note')}</button>
                            )}
                            {moreItems.length > 0 && <Menu label={t('More')} items={moreItems} />}
                        </div>
                    </div>
                </div>
            </header>

            <div className="grid max-w-[90rem] grid-cols-1 items-start gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                <div className="min-w-0 space-y-6">
                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Orders and invoices')}</h2>
                            <button
                                type="button"
                                onClick={() => router.push(isMD ? `${invoicesHomePath(pathname)}?search=${encodeURIComponent(String(client.id || params.id))}` : `/sales/orders?clientId=${encodeURIComponent(params.id)}&clientName=${encodeURIComponent(client.name)}`)}
                                className="text-[14px] text-accent hover:underline"
                            >
                                {t('View all')}
                            </button>
                        </div>
                        {invoices.length > 0 ? (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-[14px]">
                                    <thead>
                                        <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                            <th className="h-10 pl-5 pr-3 font-normal">{t('Invoice')}</th>
                                            <th className="px-3 font-normal">{t('Issued on')}</th>
                                            <th className="px-3 font-normal">{t('Status')}</th>
                                            <th className="pl-3 pr-5 text-right font-normal">{t('Amount')}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                        {invoices.map((inv) => (
                                            <tr key={inv.id} onClick={() => router.push(`${invoicesHomePath(pathname)}/${inv.id}`)} className="h-[52px] cursor-pointer hover:bg-surface-elevated">
                                                <td className="whitespace-nowrap pl-5 pr-3 font-medium text-primary tabular-nums">
                                                    <Link href={`${invoicesHomePath(pathname)}/${inv.id}`} onClick={(e) => e.stopPropagation()} className="hover:text-accent hover:underline">{inv.invoice_number}</Link>
                                                </td>
                                                <td className="whitespace-nowrap px-3 text-secondary tabular-nums">{inv.issued_date || t('Draft')}</td>
                                                <td className="px-3"><span className={`badge ${statusBadge(inv.status)}`}>{t(inv.status)}</span></td>
                                                <td className="whitespace-nowrap pl-3 pr-5 text-right font-medium text-primary tabular-nums">{inr(inv.total)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <p className="px-5 py-8 text-[14px] text-muted">{t('No invoices for this client yet.')}</p>
                        )}
                    </section>

                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Tasks')}</h2>
                            <span className="text-[13px] text-muted tabular-nums">{tasks.filter(x => x.status === 'Open').length} {t('open')}</span>
                        </div>
                        {tasks.length > 0 ? (
                            <ul className="divide-y divide-border-subtle">
                                {tasks.map((task) => (
                                    <li key={task.id} className="flex items-center justify-between gap-4 px-5 py-3">
                                        <p className={`text-[14px] ${task.status === 'Completed' ? 'text-muted line-through' : 'text-primary'}`}>{task.title}</p>
                                        <div className="flex shrink-0 items-center gap-3 text-[13px] text-muted">
                                            {task.priority === 'High' && <span className="badge badge-error">{t('High priority')}</span>}
                                            <span className="tabular-nums">{task.due}</span>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="px-5 py-8 text-[14px] text-muted">{t('No tasks for this client.')}</p>
                        )}
                    </section>

                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Notes')}</h2>
                            {client.permissions?.canAddNote && (
                                <button onClick={handleAddNote} className="text-[14px] text-accent hover:underline">{t('Add note')}</button>
                            )}
                        </div>
                        {notes.length > 0 ? (
                            <ul className="divide-y divide-border-subtle">
                                {notes.map((note) => (
                                    <li key={note.id} className="px-5 py-4">
                                        <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-primary">{note.content}</p>
                                        <p className="mt-1 text-[13px] text-muted">{note.author}, {note.date}</p>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="px-5 py-8 text-[14px] text-muted">{t('No notes yet.')}</p>
                        )}
                    </section>

                    <MeetingCallPanel parentType="client" parentId={params.id} hideHistory onChanged={fetchClientData} />
                    <LeadEmailPanel clientId={params.id} contactEmail={client.email} hideHistory onChanged={fetchClientData} />
                    <ClientCasesPanel clientId={params.id} />
                </div>

                <div className="min-w-0 space-y-6">
                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Money')}</h2>
                        </div>
                        <dl className="px-5 py-1 text-[14px]">
                            <div className="flex items-baseline justify-between border-b border-border-subtle py-3">
                                <dt className="text-primary">{t('Billed so far')}</dt>
                                <dd className="text-[22px] font-semibold text-primary tabular-nums" style={{ fontStretch: '90%' }}>{inr(billed)}</dd>
                            </div>
                            <div className="flex items-baseline justify-between border-b border-border-subtle py-2.5">
                                <dt className="text-secondary">{t('Paid')}</dt>
                                <dd className="font-medium text-primary tabular-nums">{inr(paid)}</dd>
                            </div>
                            <div className="flex items-baseline justify-between py-2.5">
                                <dt className="text-secondary">{t('Waiting for payment')}</dt>
                                <dd className={`font-medium tabular-nums ${waiting > 0 ? 'text-warning' : 'text-primary'}`}>{inr(waiting)}</dd>
                            </div>
                        </dl>
                    </section>

                    <section className="panel">
                        <div className="panel-head">
                            <h2 className="text-[16px] font-semibold text-primary">{t('Client details')}</h2>
                        </div>
                        <dl className="px-5 py-1">
                            {facts.map(([label, value]) => (
                                <div key={label} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 border-b border-border-subtle py-2.5 text-[14px] last:border-b-0">
                                    <dt className="text-muted">{label}</dt>
                                    <dd className="break-words text-primary">{value}</dd>
                                </div>
                            ))}
                        </dl>
                        <div className="space-y-4 border-t border-border-subtle px-5 py-4">
                            <ClientGstinField
                                clientId={client.id}
                                gstin={client.gstin}
                                canEdit={!!client.permissions?.canEdit}
                                onSaved={() => fetchClientData()}
                            />
                            <ClientAccountField
                                clientId={client.id}
                                accountId={client.account_id}
                                accountName={client.account_name}
                                canEdit={!!client.permissions?.canEdit}
                                onSaved={() => fetchClientData()}
                            />
                        </div>
                    </section>

                    <DocumentsList
                        entityType="client"
                        entityId={params.id}
                        canDelete={true}
                        canUpload={true}
                    />

                    <ActivityFeed entityType="client" entityId={params.id} reloadKey={client.id} />
                </div>
            </div>

            <TaskModal
                isOpen={isTaskModalOpen}
                onClose={() => setIsTaskModalOpen(false)}
                onRefresh={fetchClientData}
                currentClientId={params.id}
            />
            <NoteModal
                isOpen={isNoteModalOpen}
                onClose={() => setIsNoteModalOpen(false)}
                onRefresh={fetchClientData}
                endpoint={`/clients/${params.id}/notes`}
            />
            <CreateOrderModal
                isOpen={isOrderModalOpen}
                onClose={() => setIsOrderModalOpen(false)}
                onCreated={() => { setIsOrderModalOpen(false); fetchClientData(); }}
                clientId={params.id}
                clientName={client.name}
            />
        </div>
    );
}
