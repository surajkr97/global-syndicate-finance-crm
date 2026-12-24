'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams, usePathname } from 'next/navigation';
import Link from 'next/link';
import { formatDistanceToNow, parseISO, differenceInDays } from 'date-fns';
import api from '../../services/api';
import { normalizeLeadStatus } from '../../lib/leadStatus';
import { leadsHomePath, unassignedLeadsPath } from '../../lib/leadsPaths';
import { announceLeadsChanged, useLiveRefresh } from '../../lib/useLiveRefresh';
import LeadModal from './LeadModal';
import LeadImportModal from './LeadImportModal';
import BulkAssignBar, { SelectBox, canBulkAssign } from './BulkAssignBar';
import { useImportUndo } from '../shared/CsvImportModal';
import { useNotification } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import { useT } from '../../contexts/LocaleContext';
import Skeleton, { TableRowSkeleton } from '../shared/Skeleton';
import Tabs from '../ui/Tabs';
import Menu from '../ui/Menu';
import SearchBox from '../ui/SearchBox';
import {
  Plus, ChevronRight, Upload
} from 'lucide-react';

const ASSIGNMENT_TABS = [
  { id: 'claimed', label: 'Claimed' },
  { id: 'open', label: 'Open' },
  { id: 'all', label: 'All leads' },
];

const PAGE_SIZE = 50;

const TONE_DOT = {
  bad: 'bg-error',
  good: 'bg-success',
  info: 'bg-accent',
  warn: 'bg-warning',
  quiet: 'bg-border-strong',
};

const STATUS_STYLES = {
  'Active': 'badge-neutral',
  'Converted': 'badge-success',
  'Lost': 'badge-neutral'
};

export default function Leads() {
  const [activeTab, setActiveTab] = useState('claimed');
  const [leads, setLeads] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(null);
  const [selected, setSelected] = useState([]);
  const latestRequest = useRef(0);
  
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const basePath = leadsHomePath(pathname);
  const { showToast } = useNotification();
  const { user } = useAuth();
  const t = useT();
  const [formMeta, setFormMeta] = useState(null);
  const [copied, setCopied] = useState(false);
  const [copiedWidget, setCopiedWidget] = useState(false);

  useEffect(() => {
    setNow(new Date());
    if (searchParams.get('action') === 'new') {
      setIsModalOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchText.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    fetchLeads();
  }, [activeTab, page, search, user?.id, user?.role]);

  useEffect(() => {
    setSelected([]);
  }, [activeTab, page, search]);

  useEffect(() => {
    api.get('/lead-forms')
      .then((res) => setFormMeta(res.data))
      .catch(() => setFormMeta(null));
  }, []);

  useEffect(() => {
    const role = user?.role;
    if (role !== 'admin' && role !== 'md') return undefined;
    let cancelled = false;
    (async () => {
      try {
        const status = await api.get('/import/sheets');
        if (!status.data?.url) return;
        const last = status.data?.last_synced_at;
        const stale = !last || (Date.now() - new Date(last).getTime()) > 2 * 60 * 1000;
        if (!stale) return;
        const synced = await api.post('/import/sheets/sync');
        if (!cancelled && (synced.data?.created || 0) > 0) fetchLeads();
      } catch {
        // A private sheet or a missing link does not block the leads list.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.role]);

  const fetchLeads = async ({ silent = false } = {}) => {
    const request = ++latestRequest.current;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const response = await api.get('/leads', {
        params: {
          limit: PAGE_SIZE,
          skip: page * PAGE_SIZE,
          ...(activeTab === 'claimed' ? { claimed: true } : {}),
          ...(activeTab === 'open' ? { unassigned: true } : {}),
          ...(search ? { search } : {}),
        },
      });
      if (request !== latestRequest.current) return;
      const data = (response.data?.items ?? []).map((l) => ({ ...l, status: normalizeLeadStatus(l.status) }));
      const count = Number(response.data?.total) || 0;
      if (data.length === 0 && page > 0) {
        setPage(Math.max(0, Math.ceil(count / PAGE_SIZE) - 1));
        return;
      }
      setLeads(data);
      setTotal(count);
    } catch (err) {
      console.error("Failed to fetch leads", err);
      // A failed background refresh keeps the list on screen; the next one will try again.
      if (!silent) setError('Unable to load leads. Please try again.');
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  };

  useLiveRefresh(() => fetchLeads({ silent: true }));

  const handleLeadCreated = (lead) => {
    const isOpen = lead?.assigned_to_id == null;
    setActiveTab((tab) => {
      if (tab === 'all') return tab;
      return isOpen ? 'open' : 'claimed';
    });
    setPage(0);
    showToast(t(isOpen ? 'Lead created. It is open for your team to claim.' : 'Lead created'), 'success');
    announceLeadsChanged();
  };

  const { canUndo, undo, undoing, refreshBatch } = useImportUndo('lead', fetchLeads);

  const formUrl = formMeta?.public_path
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}${formMeta.public_path}`
    : '';
  const canEditForm = user?.role === 'admin' || user?.role === 'md';

  const copyFormLink = async () => {
    if (!formUrl) return;
    try {
      await navigator.clipboard.writeText(formUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast('Could not copy link', 'error');
    }
  };

  const copyWidgetSnippet = async () => {
    if (!formMeta?.embed_script_path) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const snippet = `<script src="${origin}${formMeta.embed_script_path}" async></script>`;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedWidget(true);
      setTimeout(() => setCopiedWidget(false), 1500);
    } catch {
      showToast('Could not copy widget snippet', 'error');
    }
  };

  const onDefaultTeamChange = async (e) => {
    const value = e.target.value ? Number(e.target.value) : null;
    try {
      const res = await api.patch('/lead-forms', { default_team_id: value });
      setFormMeta(res.data);
    } catch {
      showToast('Could not update form team', 'error');
    }
  };

  const safeParseISO = (s) => {
    if (!s || typeof s !== 'string') return null;
    try {
      const d = parseISO(s);
      return isNaN(d.getTime()) ? null : d;
    } catch {
      return null;
    }
  };

  const getEngagementSignal = (lead) => {
    if (!now) return { text: '', tone: 'quiet' };
    const nextTaskDate = safeParseISO(lead.next_task);
    if (nextTaskDate) {
      const daysDiff = differenceInDays(nextTaskDate, now);
      if (daysDiff < 0) return { text: 'Follow-up overdue', tone: 'bad' };
      if (daysDiff === 0) return { text: 'Follow-up today', tone: 'good' };
    }
    const lastResp = safeParseISO(lead.last_response_at);
    if (lastResp) return { text: `Responded ${formatDistanceToNow(lastResp, { addSuffix: true })}`, tone: 'info' };
    const lastContact = safeParseISO(lead.last_contacted_at);
    if (lastContact) {
      const daysSinceContact = differenceInDays(now, lastContact);
      if (daysSinceContact > 2) return { text: 'Awaiting response', tone: 'warn' };
      return { text: `Contacted ${daysSinceContact === 0 ? 'today' : daysSinceContact + ' days ago'}`, tone: 'quiet' };
    }
    return { text: '', tone: 'quiet' };
  };

  if (loading && leads.length === 0) {
    return (
      <div className="min-h-[calc(100vh-56px)] bg-page">
        <div className="bg-surface border-b border-border px-6 py-4">
          <div className="max-w-[1400px] mx-auto flex items-center justify-between">
            <div className="space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-32 opacity-60" />
            </div>
          </div>
        </div>
        <div className="max-w-[1400px] mx-auto px-6 py-8">
            <div className="bg-surface rounded border border-border overflow-hidden">
                {[...Array(6)].map((_, i) => <TableRowSkeleton key={i} />)}
            </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-56px)] bg-page">
        <div className="flex flex-col items-center gap-3">
          <div className="text-[13px] text-error">{error}</div>
          <button onClick={fetchLeads} className="btn btn-primary">{t('Retry')}</button>
        </div>
      </div>
    );
  }

  const showOwner = user?.role !== 'sales';
  const bulk = canBulkAssign(user?.role);
  const pageIds = leads.map((lead) => lead.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const toggleLead = (id, on) => setSelected((prev) => (on ? [...prev, id] : prev.filter((x) => x !== id)));
  const toggleAll = (on) => setSelected(on ? pageIds : []);
  const gridCols = showOwner
    ? 'lg:grid-cols-[minmax(0,2.2fr)_180px_minmax(0,1.6fr)_minmax(0,1fr)_20px]'
    : 'lg:grid-cols-[minmax(0,2.2fr)_180px_minmax(0,1.6fr)_20px]';

  const moreItems = [
    { label: t('Unassigned Pool'), href: unassignedLeadsPath(pathname) },
    { label: t('Trash'), href: `${basePath}/trash` },
    ...(canUndo ? [{ label: t('Undo last import'), onClick: undo, disabled: undoing }] : []),
    ...(formMeta ? [
      { label: copied ? t('Copied') : t('Copy website form link'), onClick: copyFormLink },
      { label: copiedWidget ? t('Copied') : t('Copy chat widget code'), onClick: copyWidgetSnippet },
    ] : []),
  ];

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page flex flex-col">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Leads')}</h1>
          <p className="page-subtitle">{t('People who have shown interest but are not clients yet')}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <Menu
            label={t('More')}
            items={moreItems}
            footer={formMeta && canEditForm && Array.isArray(formMeta.teams) && formMeta.teams.length > 0 ? (
              <label className="block text-[13px] text-muted">
                {t('Team for website form leads')}
                <select
                  value={formMeta.default_team_id ?? ''}
                  onChange={onDefaultTeamChange}
                  className="mt-1 h-9 w-full text-[13px] border border-border-strong rounded-md px-2 bg-surface text-primary"
                  aria-label="Website form default team"
                >
                  <option value="">{t('No team')}</option>
                  {formMeta.teams.map((team) => (
                    <option key={team.id} value={team.id}>{team.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
          />
          <button
            type="button"
            onClick={() => setIsImportOpen(true)}
            className="btn btn-secondary"
          >
            <Upload size={14} aria-hidden="true" /> {t('Import')}
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="btn btn-primary"
          >
            <Plus size={14} strokeWidth={2.25} aria-hidden="true" /> {t('Add lead')}
          </button>
        </div>
      </div>

      <div className={`page-body flex-1 w-full ${selected.length ? 'pb-24' : ''}`}>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-border">
          <Tabs
            className="flex-1 min-w-[15rem]"
            label={t('Lead list')}
            value={activeTab}
            onChange={(id) => { setActiveTab(id); setPage(0); }}
            tabs={ASSIGNMENT_TABS.map((tab) => ({ ...tab, label: t(tab.label) }))}
          />
          <SearchBox
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={t('Search leads')}
            className="w-full sm:w-64 mb-1.5"
          />
        </div>

        {bulk && (
          <BulkAssignBar
            selectedIds={selected}
            onClear={() => setSelected([])}
            onDone={() => { setSelected([]); fetchLeads({ silent: true }); }}
          />
        )}

        <div className="panel mt-4">
          <div className="hidden lg:flex items-center h-10 border-b border-border bg-surface-elevated text-[13px] text-muted">
            {bulk && (
              <div className="pl-3">
                <SelectBox
                  checked={allOnPage}
                  indeterminate={!allOnPage && selected.length > 0}
                  onChange={toggleAll}
                  label={t('Select all on this page')}
                />
              </div>
            )}
            <div className={`flex-1 grid ${gridCols} items-center gap-4 ${bulk ? 'pl-2 pr-5' : 'px-5'}`}>
              <div>{t('Lead')}</div>
              <div>{t('Status')}</div>
              <div>{t('Next step')}</div>
              {showOwner && <div>{t('Owner')}</div>}
              <div />
            </div>
          </div>
          <div className="divide-y divide-border-subtle">
            {leads.length === 0 ? (
              <div className="py-16 text-center text-muted text-[14px]">
                {search ? t('No leads match your search. Try a name, company or phone number.') : t('No leads in this view yet. Add a lead or import a file to get started.')}
              </div>
            ) : (
              leads.map((lead) => {
                const signal = getEngagementSignal(lead);
                const isMuted = ['Converted', 'Lost', 'Lost Client'].includes(lead.status);
                const isSelected = bulk && selected.includes(lead.id);

                return (
                  <div key={lead.id} className={`flex items-center ${isSelected ? 'bg-surface-elevated' : ''}`}>
                    {bulk && (
                      <div className="pl-3">
                        <SelectBox
                          checked={isSelected}
                          onChange={(on) => toggleLead(lead.id, on)}
                          label={`${t('Select')} ${lead.name}`}
                        />
                      </div>
                    )}
                    <Link
                      href={`${basePath}/${lead.id}`}
                      className={`group flex-1 min-w-0 grid grid-cols-[minmax(0,1fr)_auto] ${gridCols} items-center gap-x-4 gap-y-1 ${bulk ? 'pl-2 pr-5' : 'px-5'} py-2.5 min-h-[56px] hover:bg-surface-elevated focus-visible:bg-surface-elevated focus-visible:outline-none ${isMuted ? 'opacity-60' : ''}`}
                    >
                      <div className="min-w-0 col-start-1">
                        <div className="flex items-center gap-2">
                          <p className="text-[14px] font-medium text-primary truncate">{lead.name}</p>
                          {!lead.assigned_to_id && (
                            <span className="badge badge-warning shrink-0">{t('Open')}</span>
                          )}
                        </div>
                        {lead.company && (
                          <p className="text-[13px] text-muted truncate">{lead.company}</p>
                        )}
                      </div>
                      <div className="col-start-2 row-start-1 lg:col-auto lg:row-auto min-w-0">
                        {lead.open_deal ? (
                          <span className="badge badge-info max-w-full truncate" title={`${t('Deal')}: ${lead.open_deal.stage}`}>
                            {t('Deal')}: {lead.open_deal.stage}
                          </span>
                        ) : (
                          <span className={`badge ${STATUS_STYLES[lead.status] || STATUS_STYLES['Active']}`}>
                            {t(lead.status === 'Converted' ? 'Client' : lead.status)}
                          </span>
                        )}
                      </div>
                      <div className="col-span-2 lg:col-auto min-w-0">
                        {signal.text && (
                          <span className="flex items-center gap-2 text-[13px] text-secondary min-w-0">
                            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full shrink-0 ${TONE_DOT[signal.tone]}`} />
                            <span className="truncate">{signal.text}</span>
                          </span>
                        )}
                      </div>
                      {showOwner && (
                        <div className="hidden lg:block text-[13px] text-secondary truncate">
                          {lead.assigned_to_name || <span className="text-muted">{t('Unassigned')}</span>}
                        </div>
                      )}
                      <ChevronRight size={16} aria-hidden="true" className="hidden lg:block text-muted group-hover:text-accent" />
                    </Link>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between">
          <span className="text-[13px] text-muted tabular-nums">
            {total > PAGE_SIZE ? `${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, total)} / ` : ''}{total} {t('Leads')}
          </span>
          {total > PAGE_SIZE && (
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-secondary disabled:opacity-50" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                {t('Previous')}
              </button>
              <button type="button" className="btn btn-secondary disabled:opacity-50" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>
                {t('Next')}
              </button>
            </div>
          )}
        </div>
      </div>

      <LeadModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onRefresh={fetchLeads}
        onCreated={handleLeadCreated}
      />
      <LeadImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onRefresh={() => { fetchLeads(); refreshBatch(); }}
      />
    </div>
  );
}
