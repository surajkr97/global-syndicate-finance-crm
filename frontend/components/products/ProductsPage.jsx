'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../services/api';
import { ShoppingBag, Plus, Trash2, Ban, Package, Wrench, Repeat } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';
import Segmented from '../ui/Segmented';
import SearchBox from '../ui/SearchBox';
import { inr } from '../dashboard/format';

const KINDS = [
    { value: 'goods', label: 'Goods', hint: 'Physical items in stock', Icon: Package },
    { value: 'service', label: 'Service', hint: 'One-off work', Icon: Wrench },
    { value: 'subscription', label: 'Subscription', hint: 'Repeats every period', Icon: Repeat },
];

const BILLING_INTERVALS = [
    { value: 'monthly', label: 'Monthly' },
    { value: 'yearly', label: 'Yearly' },
    { value: 'one_time', label: 'One-time' },
];

const DEFAULT_UNITS = {
    goods: 'unit',
    service: 'job',
    subscription: 'seat',
};

const EMPTY_FORM = {
    name: '',
    sku: '',
    kind: 'goods',
    billing_interval: 'monthly',
    unit: 'unit',
    unit_price: 0,
    tax_rate: 18,
    hsn: '',
    stock_item_id: '',
};

const ALL_KIND_VALUES = KINDS.map((k) => k.value);

function kindMeta(kind) {
    return KINDS.find((k) => k.value === kind) || KINDS[0];
}

function emptyForm(kind) {
    const next = kind || 'goods';
    return { ...EMPTY_FORM, kind: next, unit: DEFAULT_UNITS[next] || 'unit' };
}

export default function ProductsPage({ canManage = false, roleLabel = 'Team', manageKinds }) {
    const t = useT();
    const writableKinds = manageKinds ?? (canManage ? ALL_KIND_VALUES : []);
    const canWrite = writableKinds.length > 0;
    const defaultKind = writableKinds.includes('goods') ? 'goods' : (writableKinds[0] || 'goods');
    const addKinds = KINDS.filter((k) => writableKinds.includes(k.value));
    const canLinkStock = writableKinds.includes('goods');

    const [items, setItems] = useState([]);
    const [stockItems, setStockItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [search, setSearch] = useState('');
    const [kindFilter, setKindFilter] = useState('all');
    const [newItem, setNewItem] = useState(() => emptyForm(defaultKind));

    const fetchItems = useCallback(async (showLoader = true) => {
        try {
            if (showLoader) {
                setLoading(true);
            }
            setError(null);
            const [productsRes, inventoryRes] = await Promise.all([
                api.get('/products', { params: { active_only: false, limit: 500 } }),
                canLinkStock
                    ? api.get('/inventory', { params: { limit: 500 } })
                    : Promise.resolve({ data: { items: [] } }),
            ]);
            setItems(productsRes.data?.items || []);
            setStockItems(inventoryRes.data?.items || []);
        } catch (err) {
            console.error('Failed to fetch products', err);
            setItems([]);
            setError(err.response?.data?.detail || 'Products could not be loaded. Try again.');
        } finally {
            if (showLoader) {
                setLoading(false);
            }
        }
    }, [canLinkStock]);

    useEffect(() => {
        fetchItems();
    }, [fetchItems]);

    const setKind = (kind) => {
        setNewItem((prev) => ({
            ...prev,
            kind,
            unit: DEFAULT_UNITS[kind] || 'unit',
            stock_item_id: kind === 'goods' ? prev.stock_item_id : '',
            billing_interval: kind === 'subscription' ? (prev.billing_interval || 'monthly') : 'monthly',
        }));
    };

    const handleCreate = async () => {
        if (!newItem.name.trim()) return;
        try {
            const payload = {
                name: newItem.name.trim(),
                sku: newItem.sku.trim() || null,
                kind: newItem.kind,
                unit: newItem.unit.trim() || DEFAULT_UNITS[newItem.kind] || 'unit',
                unit_price: Number(newItem.unit_price) || 0,
                tax_rate: Number(newItem.tax_rate) || 0,
                hsn: newItem.hsn.trim() || null,
            };
            if (newItem.kind === 'subscription') {
                payload.billing_interval = newItem.billing_interval || 'monthly';
            }
            if (newItem.kind === 'goods' && newItem.stock_item_id) {
                payload.stock_item_id = Number(newItem.stock_item_id);
            }
            await api.post('/products', payload);
            setNewItem(emptyForm(defaultKind));
            fetchItems(false);
        } catch (err) {
            setError(err.response?.data?.detail || 'The product could not be added.');
        }
    };

    const deactivateItem = async (id, name) => {
        if (!window.confirm(`Switch off “${name}”? It stays on past quotes and invoices.`)) return;
        try {
            await api.patch(`/products/${id}`, { is_active: false });
            fetchItems(false);
        } catch (err) {
            setError(err.response?.data?.detail || 'The product could not be switched off.');
        }
    };

    const deleteItem = async (id, name) => {
        if (!window.confirm(`Delete “${name}”? This is refused if a quote or invoice uses it.`)) return;
        try {
            await api.delete(`/products/${id}`);
            fetchItems(false);
        } catch (err) {
            setError(err.response?.data?.detail || 'The product could not be deleted.');
        }
    };

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return items.filter((item) => {
            const kind = item.kind || 'goods';
            if (kindFilter !== 'all' && kind !== kindFilter) return false;
            if (!q) return true;
            return (
                (item.name || '').toLowerCase().includes(q) ||
                (item.sku || '').toLowerCase().includes(q) ||
                (item.hsn || '').toLowerCase().includes(q) ||
                kind.includes(q)
            );
        });
    }, [items, search, kindFilter]);

    const isEmptyCatalog = !loading && items.length === 0;

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div>
                    <h1 className="page-title">{t('Products')}</h1>
                    <p className="page-subtitle">
                        {writableKinds.includes('goods')
                            ? t('Goods, services and subscriptions you sell. Only goods can be linked to stock.')
                            : t('Services and subscriptions you sell. Physical stock is on the Stock page.')}
                    </p>
                </div>
            </div>

            <div className="page-body space-y-5">
                {error && (
                    <div className="rounded-md border border-error/30 bg-error/10 px-4 py-3 text-[14px] text-error" role="alert">
                        {error}
                    </div>
                )}

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <SearchBox
                        id="products-search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={t('Search by name, SKU, HSN, or type')}
                        className="max-w-md flex-1"
                    />
                    <Segmented
                        label={t('Filter by type')}
                        value={kindFilter}
                        onChange={setKindFilter}
                        options={[{ id: 'all', label: t('All') }, ...KINDS.map((k) => ({ id: k.value, label: t(k.label) }))]}
                    />
                    <span className="whitespace-nowrap text-[13px] text-muted tabular-nums">
                        {filtered.length} {t('items')}
                    </span>
                </div>

                {canWrite && (
                    <div className="panel p-5 space-y-4">
                        <h2 className="text-[15px] font-semibold text-primary">{t('Add a product')}</h2>

                        <div className="flex flex-wrap gap-2" role="group" aria-label="Product type">
                            {addKinds.map(({ value, label, hint, Icon }) => {
                                const selected = newItem.kind === value;
                                return (
                                    <button
                                        key={value}
                                        type="button"
                                        onClick={() => setKind(value)}
                                        className={`flex items-center gap-2 px-3 py-2 rounded-md border text-left transition-colors ${
                                            selected
                                                ? 'border-accent bg-accent-subtle text-primary'
                                                : 'border-border bg-surface text-muted hover:text-primary'
                                        }`}
                                    >
                                        <Icon size={14} aria-hidden="true" />
                                        <span>
                                            <span className="block text-[14px] font-medium">{t(label)}</span>
                                            <span className="block text-[13px] text-muted">{t(hint)}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-8 gap-4 items-end">
                            <div className="space-y-1.5 md:col-span-2">
                                <label htmlFor="product-name" className="text-[13px] text-muted">Name</label>
                                <input
                                    id="product-name"
                                    className="input"
                                    placeholder="Name"
                                    value={newItem.name}
                                    onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label htmlFor="product-sku" className="text-[13px] text-muted">SKU</label>
                                <input
                                    id="product-sku"
                                    className="input"
                                    placeholder="SKU"
                                    value={newItem.sku}
                                    onChange={(e) => setNewItem({ ...newItem, sku: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label htmlFor="product-unit" className="text-[13px] text-muted">Unit</label>
                                <input
                                    id="product-unit"
                                    className="input"
                                    placeholder={DEFAULT_UNITS[newItem.kind] || 'unit'}
                                    value={newItem.unit}
                                    onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label htmlFor="product-price" className="text-[13px] text-muted">
                                    {newItem.kind === 'subscription' ? 'Price per period' : 'Price'}
                                </label>
                                <input
                                    id="product-price"
                                    type="number"
                                    min={0}
                                    step={0.01}
                                    className="input"
                                    value={newItem.unit_price}
                                    onChange={(e) => setNewItem({ ...newItem, unit_price: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label htmlFor="product-tax" className="text-[13px] text-muted">Tax %</label>
                                <input
                                    id="product-tax"
                                    type="number"
                                    min={0}
                                    max={100}
                                    step={0.01}
                                    className="input"
                                    value={newItem.tax_rate}
                                    onChange={(e) => setNewItem({ ...newItem, tax_rate: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label htmlFor="product-hsn" className="text-[13px] text-muted">
                                    {newItem.kind === 'goods' ? 'HSN' : 'HSN / SAC'}
                                </label>
                                <input
                                    id="product-hsn"
                                    className="input"
                                    placeholder={newItem.kind === 'goods' ? 'HSN' : 'SAC'}
                                    value={newItem.hsn}
                                    onChange={(e) => setNewItem({ ...newItem, hsn: e.target.value })}
                                />
                            </div>

                            {newItem.kind === 'subscription' && (
                                <div className="space-y-1.5">
                                    <label htmlFor="product-billing" className="text-[13px] text-muted">Billing</label>
                                    <select
                                        id="product-billing"
                                        className="input"
                                        value={newItem.billing_interval}
                                        onChange={(e) => setNewItem({ ...newItem, billing_interval: e.target.value })}
                                    >
                                        {BILLING_INTERVALS.map((b) => (
                                            <option key={b.value} value={b.value}>{b.label}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {newItem.kind === 'goods' && (
                                <div className="space-y-1.5 lg:col-span-2">
                                    <label htmlFor="product-stock" className="text-[13px] text-muted">
                                        Stock link (optional)
                                    </label>
                                    <select
                                        id="product-stock"
                                        className="input"
                                        value={newItem.stock_item_id}
                                        onChange={(e) => setNewItem({ ...newItem, stock_item_id: e.target.value })}
                                    >
                                        <option value="">None, stock is not reduced</option>
                                        {stockItems.map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.name}{s.sku ? ` (${s.sku})` : ''} — {s.quantity} {s.unit || 'pcs'}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={handleCreate}
                                className="btn btn-primary w-full"
                            >
                                <Plus size={14} aria-hidden="true" /> Add
                            </button>
                        </div>
                    </div>
                )}

                <div className="panel">
                    {loading ? (
                        <div className="py-16 text-center text-[14px] text-muted" role="status">{t('Loading products')}</div>
                    ) : isEmptyCatalog ? (
                        <div className="py-24 text-center">
                            <ShoppingBag size={28} className="mx-auto text-muted mb-3" aria-hidden="true" />
                            <h3 className="text-[15px] font-medium text-primary">{t('No products yet')}</h3>
                            <p className="text-[13px] text-muted mt-1">
                                {canWrite
                                    ? (writableKinds.includes('goods')
                                        ? 'Add goods, a service, or a subscription above.'
                                        : 'Add a service or subscription above. Physical stock stays on Stock.')
                                    : 'Ask an admin to add catalog items.'}
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-[14px]">
                                    <thead>
                                        <tr className="border-b border-border bg-surface-elevated text-[13px] text-muted">
                                            <th className="px-4 h-10 font-normal">{t('Item')}</th>
                                            <th className="px-4 h-10 font-normal">{t('Type')}</th>
                                            <th className="px-4 h-10 font-normal">{t('SKU')}</th>
                                            <th className="px-4 h-10 font-normal">{t('Unit')}</th>
                                            <th className="px-4 h-10 font-normal text-right">{t('Price')}</th>
                                            <th className="px-4 h-10 font-normal text-right">{t('Tax %')}</th>
                                            <th className="px-4 h-10 font-normal">{t('Status')}</th>
                                            {canWrite && (
                                                <th className="px-4 h-10 font-normal text-right">{t('Actions')}</th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle">
                                        {filtered.map((item) => {
                                            const meta = kindMeta(item.kind || 'goods');
                                            const Icon = meta.Icon;
                                            const interval =
                                                item.kind === 'subscription' && item.billing_interval
                                                    ? BILLING_INTERVALS.find((b) => b.value === item.billing_interval)?.label
                                                    : null;
                                            return (
                                                <tr key={item.id} className="group h-[52px] hover:bg-surface-elevated">
                                                    <td className="px-4">
                                                        <div className="flex items-center gap-3">
                                                            <Icon size={16} className="text-muted" aria-hidden="true" />
                                                            <div>
                                                                <span className="block font-medium text-primary">{item.name}</span>
                                                                {item.stock_item_id != null && (
                                                                    <span className="text-[13px] text-muted">
                                                                        Linked to stock
                                                                        {item.stock_quantity != null ? `, ${item.stock_quantity} in stock` : ''}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-4">
                                                        <span className="badge badge-neutral">
                                                            {meta.label}
                                                            {interval ? `, ${interval}` : ''}
                                                        </span>
                                                    </td>
                                                    <td className="px-4">
                                                        <span className="text-secondary tabular-nums">{item.sku || '—'}</span>
                                                    </td>
                                                    <td className="px-4 text-secondary">{item.unit || 'unit'}</td>
                                                    <td className="px-4 text-right">
                                                        <span className="font-medium text-primary tabular-nums">
                                                            {inr(item.unit_price || 0)}
                                                            {interval ? (
                                                                <span className="text-[13px] font-normal text-muted"> / {interval.toLowerCase()}</span>
                                                            ) : null}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 text-right tabular-nums text-primary">{Number(item.tax_rate || 0)}%</td>
                                                    <td className="px-4">
                                                        {item.is_active ? (
                                                            <span className="badge badge-success">Active</span>
                                                        ) : (
                                                            <span className="badge badge-neutral">Inactive</span>
                                                        )}
                                                    </td>
                                                    {canWrite && (
                                                        <td className="px-4 text-right">
                                                            {writableKinds.includes(item.kind || 'goods') ? (
                                                            <div className="flex items-center justify-end gap-2">
                                                                {item.is_active && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => deactivateItem(item.id, item.name)}
                                                                        title="Switch off"
                                                                        className="w-8 h-8 flex items-center justify-center rounded-md border border-border-strong bg-surface text-secondary hover:text-warning"
                                                                    >
                                                                        <Ban size={14} aria-hidden="true" />
                                                                        <span className="sr-only">Switch off {item.name}</span>
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => deleteItem(item.id, item.name)}
                                                                    title="Delete"
                                                                    className="w-8 h-8 flex items-center justify-center rounded-md border border-border-strong bg-surface text-secondary hover:text-error"
                                                                >
                                                                    <Trash2 size={14} aria-hidden="true" />
                                                                    <span className="sr-only">Delete {item.name}</span>
                                                                </button>
                                                            </div>
                                                            ) : null}
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {filtered.length === 0 && (
                                <div className="py-16 text-center">
                                    <p className="text-[14px] text-muted">No products match these filters.</p>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
