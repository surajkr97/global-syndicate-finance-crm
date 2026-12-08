'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../services/api';
import { Package, Plus, Minus, Trash2 } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';
import SearchBox from '../ui/SearchBox';
import { inr } from '../dashboard/format';
import { LoadingBlock } from '../insights/PageHead';

const STOCK_POLL_INTERVAL_MS = 30000;

export default function StockPage({ canManage = false, roleLabel = 'Team' }) {
    const t = useT();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [newItem, setNewItem] = useState({
        name: '',
        sku: '',
        category: '',
        unit: 'pcs',
        unit_price: 0,
        quantity: 0,
        reorder_level: 0,
    });

    const fetchItems = useCallback(async (showLoader = true) => {
        try {
            if (showLoader) {
                setLoading(true);
            }
            const res = await api.get('/inventory', { params: { limit: 500 } });
            setItems(res.data?.items || []);
        } catch (err) {
            console.error('Failed to fetch stock', err);
            setItems([]);
        } finally {
            if (showLoader) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        fetchItems(true);
        const intervalId = setInterval(() => {
            fetchItems(false);
        }, STOCK_POLL_INTERVAL_MS);
        return () => clearInterval(intervalId);
    }, [fetchItems]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return items;
        return items.filter((it) =>
            [it.name, it.sku, it.category].some((v) => (v || '').toLowerCase().includes(q))
        );
    }, [items, search]);

    const handleCreate = async () => {
        if (!newItem.name.trim()) {
            alert('Type an item name.');
            return;
        }
        try {
            await api.post('/inventory', {
                ...newItem,
                unit_price: Number(newItem.unit_price || 0),
                quantity: Number(newItem.quantity || 0),
                reorder_level: Number(newItem.reorder_level || 0),
            });
            setNewItem({
                name: '',
                sku: '',
                category: '',
                unit: 'pcs',
                unit_price: 0,
                quantity: 0,
                reorder_level: 0,
            });
            fetchItems(false);
        } catch (err) {
            const detail = err.response?.data?.detail;
            alert(typeof detail === 'string' ? detail : 'The stock item could not be added.');
        }
    };

    const adjustQty = async (id, delta) => {
        const raw = window.prompt(`How many to ${delta > 0 ? 'add' : 'remove'}?`, '1');
        if (raw === null) return;
        const abs = Number(raw);
        if (!Number.isFinite(abs) || abs <= 0) {
            alert('Enter a number above zero.');
            return;
        }
        const qty = delta > 0 ? abs : -abs;
        try {
            await api.post(`/inventory/${id}/adjust`, { quantity_change: qty });
            fetchItems(false);
        } catch (err) {
            const detail = err.response?.data?.detail;
            alert(typeof detail === 'string' ? detail : 'The quantity could not be changed.');
        }
    };

    const deleteItem = async (id, name) => {
        const confirmed = window.confirm(`Delete "${name}" for good? This cannot be undone.`);
        if (!confirmed) return;
        try {
            // Some hosting layers block DELETE; backend provides POST alias for compatibility.
            await api.post(`/inventory/${id}/delete`);
            fetchItems(false);
        } catch (err) {
            const detail = err.response?.data?.detail;
            alert(typeof detail === 'string' ? detail : 'The stock item could not be deleted.');
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-page">
                <div className="page-header"><div><h1 className="page-title">{t('Stock')}</h1></div></div>
                <LoadingBlock />
            </div>
        );
    }

    return (
        <div className="bg-page min-h-screen">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Stock</h1>
                    <p className="page-subtitle">{t('Items on hand, and what is running low')}</p>
                </div>
            </div>

            <div className="page-body space-y-5">
            <div className="flex items-center gap-3">
                <SearchBox
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by name, SKU, or category"
                    className="max-w-md flex-1"
                />
                <span className="whitespace-nowrap text-[13px] text-muted tabular-nums">
                    {filtered.length} {t('items')}
                </span>
            </div>

            {canManage && (
                <div className="panel p-5">
                    <h2 className="mb-4 text-[15px] font-semibold text-primary">{t('Add an item')}</h2>
                    <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-7 gap-4 items-end">
                        <div className="space-y-1.5 md:col-span-2">
                            <label className="text-[13px] text-muted">{t('Item name')}</label>
                            <input
                                aria-label="Name"
                                className="input"
                                placeholder="Name"
                                value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-[13px] text-muted">SKU</label>
                            <input
                                aria-label="SKU"
                                className="input"
                                placeholder="SKU"
                                value={newItem.sku} onChange={(e) => setNewItem({ ...newItem, sku: e.target.value })} />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-[13px] text-muted">Category</label>
                            <input
                                aria-label="Category"
                                className="input"
                                placeholder="Category"
                                value={newItem.category} onChange={(e) => setNewItem({ ...newItem, category: e.target.value })} />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-[13px] text-muted">Price</label>
                            <input
                                aria-label="Price"
                                type="number"
                                className="input"
                                placeholder="Price"
                                value={newItem.unit_price} onChange={(e) => setNewItem({ ...newItem, unit_price: e.target.value })} />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-[13px] text-muted">Qty</label>
                            <input
                                aria-label="Qty"
                                type="number"
                                className="input"
                                placeholder="Qty"
                                value={newItem.quantity} onChange={(e) => setNewItem({ ...newItem, quantity: e.target.value })} />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-[13px] text-muted">Reorder</label>
                            <input
                                aria-label="Reorder"
                                type="number"
                                className="input"
                                placeholder="Reorder"
                                value={newItem.reorder_level}
                                onChange={(e) => setNewItem({ ...newItem, reorder_level: e.target.value })}
                            />
                        </div>
                        <button
                            onClick={handleCreate}
                            className="btn btn-primary w-full"
                        >
                            <Plus size={14} /> Add
                        </button>
                    </div>
                </div>
            )}

            <div className="panel">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-[14px]">
                        <thead>
                            <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                <th className="px-4 h-10 font-normal">{t('Item')}</th>
                                <th className="px-4 h-10 font-normal">{t('SKU')}</th>
                                <th className="px-4 h-10 font-normal">{t('Category')}</th>
                                <th className="px-4 h-10 font-normal text-right">{t('Unit price')}</th>
                                <th className="px-4 h-10 font-normal text-right">{t('Available')}</th>
                                <th className="px-4 h-10 font-normal">{t('Status')}</th>
                                {canManage && <th className="px-4 h-10 font-normal text-right">{t('Actions')}</th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle">
                            {filtered.map((item) => (
                                <tr key={item.id} className="group h-[52px] hover:bg-surface-elevated">
                                    <td className="px-4">
                                        <div className="flex items-center gap-3">
                                            <Package size={16} className="text-muted" aria-hidden="true" />
                                            <span className="font-medium text-primary">{item.name}</span>
                                        </div>
                                    </td>
                                    <td className="px-4">
                                        <span className="text-secondary tabular-nums">{item.sku || '—'}</span>
                                    </td>
                                    <td className="px-4">
                                        <span className="text-secondary">{item.category || 'General'}</span>
                                    </td>
                                    <td className="px-4 text-right">
                                        <span className="font-medium text-primary tabular-nums">{inr(item.unit_price || 0)}</span>
                                    </td>
                                    <td className="px-4 text-right">
                                        <span className="font-medium tabular-nums text-primary">{item.quantity}</span>
                                        <span className="ml-1 text-[13px] text-muted">{item.unit || 'pcs'}</span>
                                    </td>
                                    <td className="px-4">
                                        {item.is_low_stock ? (
                                            <span className="badge badge-warning">
                                                {t('Running low')}
                                            </span>
                                        ) : (
                                            <span className="badge badge-success">
                                                {t('In stock')}
                                            </span>
                                        )}
                                    </td>
                                    {canManage && (
                                        <td className="px-4 text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                <button
                                                    onClick={() => adjustQty(item.id, +1)}
                                                    title={t('Add stock')} aria-label={t('Add stock')}
                                                    className="w-8 h-8 flex items-center justify-center rounded-md border border-border-strong bg-surface text-secondary hover:text-success"
                                                >
                                                    <Plus size={14} />
                                                </button>
                                                <button
                                                    onClick={() => adjustQty(item.id, -1)}
                                                    title={t('Remove stock')} aria-label={t('Remove stock')}
                                                    className="w-8 h-8 flex items-center justify-center rounded-md border border-border-strong bg-surface text-secondary hover:text-warning"
                                                >
                                                    <Minus size={14} />
                                                </button>
                                                <button
                                                    onClick={() => deleteItem(item.id, item.name)}
                                                    title={t('Delete item')} aria-label={t('Delete item')}
                                                    className="w-8 h-8 flex items-center justify-center rounded-md border border-border-strong bg-surface text-secondary hover:text-error"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {filtered.length === 0 && (
                    <div className="py-16 text-center">
                        <Package size={28} className="mx-auto text-muted mb-3" />
                        <h3 className="text-[15px] font-medium text-primary">{t('No stock items')}</h3>
                        <p className="mt-1 text-[14px] text-muted">{items.length === 0 ? t('No stock added yet.') : t('Nothing matches this search.')}</p>
                    </div>
                )}
            </div>
            </div>
        </div>
    );
}
