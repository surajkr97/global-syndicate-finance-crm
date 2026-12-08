'use client';

import { useState } from 'react';
import { Plus, Download, Edit2, Trash2, Lock } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';
import SearchBox from '../ui/SearchBox';
import { financeService } from '../../services/financeService';
import LedgerEntryModal from './LedgerEntryModal';

export default function LedgerView({ data }) {
    const t = useT();
    const { ledger, ledger_name, can_edit, columns, rows: initialRows } = data;
    const [rows, setRows] = useState(initialRows);
    const [searchQuery, setSearchQuery] = useState('');

    // Modal State
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [currentEntry, setCurrentEntry] = useState(null); // Null for Data, Object for Edit
    const [isSaving, setIsSaving] = useState(false);

    // Filter rows based on search
    const filteredRows = rows.filter(row =>
        Object.values(row).some(val =>
            String(val).toLowerCase().includes(searchQuery.toLowerCase())
        )
    );

    const handleAdd = () => {
        setCurrentEntry(null);
        setIsModalOpen(true);
    };

    const handleEdit = (row) => {
        setCurrentEntry(row);
        setIsModalOpen(true);
    };

    const handleDelete = async (rowId) => {
        if (!confirm(t("Delete this entry?"))) return;

        try {
            await financeService.deleteEntry(ledger, rowId);
            setRows(prev => prev.filter(r => r.id !== rowId));
        } catch (error) {
            console.error("Failed to delete entry", error);
            alert(t("The entry could not be deleted."));
        }
    };

    const handleSave = async (formData) => {
        setIsSaving(true);
        try {
            if (currentEntry) {
                // Update
                const updatedRow = await financeService.updateEntry(ledger, currentEntry.id, formData);
                setRows(prev => prev.map(r => r.id === updatedRow.id ? { ...updatedRow.data, id: updatedRow.id } : r));
            } else {
                // Create
                const newRow = await financeService.addEntry(ledger, formData);
                setRows(prev => [{ ...newRow.data, id: newRow.id }, ...prev]);
            }
            setIsModalOpen(false);
        } catch (error) {
            console.error("Failed to save entry", error);
            alert(t("The entry could not be saved. Try again."));
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="flex h-full min-h-[calc(100vh-56px)] flex-col overflow-hidden bg-page">
            <div className="page-header shrink-0">
                <div className="min-w-0">
                    <h1 className="page-title">{ledger_name || t('Ledger')}</h1>
                    <p className="page-subtitle">
                        {filteredRows.length} {filteredRows.length === 1 ? t('entry') : t('entries')}
                        {!can_edit && (
                            <span className="ml-3 inline-flex items-center gap-1 text-muted"><Lock size={12} aria-hidden="true" /> {t('View only')}</span>
                        )}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <SearchBox value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t('Search this ledger')} className="w-56" />
                    <button type="button" className="btn btn-secondary">
                        <Download size={14} aria-hidden="true" /> {t('Export')}
                    </button>
                    {can_edit && (
                        <button type="button" onClick={handleAdd} className="btn btn-primary">
                            <Plus size={14} aria-hidden="true" /> {t('Add entry')}
                        </button>
                    )}
                </div>
            </div>

            <div className="page-body min-h-0 w-full flex-1">
                <div className="panel max-h-[calc(100vh-14rem)] overflow-auto">
                    <table className="w-full border-separate border-spacing-0 text-left">
                        <thead className="sticky top-0 z-20">
                            <tr className="bg-surface-elevated">
                                {columns.map((col, idx) => (
                                    <th
                                        key={idx}
                                        className="h-10 select-none whitespace-nowrap border-b border-border px-4 text-[13px] font-normal text-muted"
                                        style={{ width: col.width || 'auto' }}
                                    >
                                        {col.label || col}
                                    </th>
                                ))}
                                {can_edit && (
                                    <th className="h-10 w-20 border-b border-border px-4 text-right text-[13px] font-normal text-muted">
                                        <span className="sr-only">{t('Actions')}</span>
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {filteredRows.length > 0 ? (
                                filteredRows.map((row, rIdx) => (
                                    <tr key={row.id || rIdx} className="group h-[52px] hover:bg-surface-elevated">
                                        {columns.map((col, cIdx) => (
                                            <td
                                                key={cIdx}
                                                className={`max-w-xs truncate border-b border-border-subtle px-4 text-[14px] text-primary tabular-nums ${col.className || ''}`}
                                            >
                                                {row[col.key] || row[col]}
                                            </td>
                                        ))}
                                        {can_edit && (
                                            <td className="whitespace-nowrap border-b border-border-subtle px-3 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => handleEdit(row)}
                                                    aria-label={t('Edit entry')}
                                                    className="rounded p-1.5 text-muted hover:bg-surface hover:text-accent"
                                                >
                                                    <Edit2 size={14} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(row.id)}
                                                    aria-label={t('Delete entry')}
                                                    className="rounded p-1.5 text-muted hover:bg-surface hover:text-error"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan={columns.length + (can_edit ? 1 : 0)} className="px-4 py-14 text-center">
                                        <p className="text-[15px] font-medium text-primary">{rows.length === 0 ? t('No entries yet') : t('No entries match')}</p>
                                        <p className="mt-1 text-[14px] text-muted">{rows.length === 0 ? (can_edit ? t('Choose Add entry to record the first one.') : t('Nothing has been recorded in this ledger.')) : t('Try a different search.')}</p>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <LedgerEntryModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                columns={columns}
                initialData={currentEntry}
                onSave={handleSave}
                isSaving={isSaving}
            />
        </div>
    );
}
