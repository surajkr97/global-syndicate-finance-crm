'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useParams, usePathname } from 'next/navigation';
import {
  ArrowLeft,
  Phone,
  Building2,
  User,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import { clientsHomePath, dealsHomePath, leadsHomePath } from '../../lib/leadsPaths';
import { announceLeadsChanged } from '../../lib/useLiveRefresh';
import api from '../../services/api';
import { useNotification } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import { useT } from '../../contexts/LocaleContext';
import Menu from '../ui/Menu';
import LeadDetailsPanel from './LeadDetailsPanel';
import LeadNotesPanel from './LeadNotesPanel';
import LeadTasksPanel from './LeadTasksPanel';
import ReassignModal from './ReassignModal';
import LeadEditModal from './LeadEditModal';
import DocumentsList from '../documents/DocumentsList';
import LeadEmailPanel from './LeadEmailPanel';
import LeadDuplicatesPanel from './LeadDuplicatesPanel';
import MeetingPanel from '../activity/MeetingPanel';
import CallLogPanel from '../activity/CallLogPanel';
import { leadAccess, leadStatusOf } from './leadAccess';
import CallButton from '../telephony/CallButton';
import ActivityFeed from '../activity/ActivityFeed';
import OpenFileDialog from './OpenFileDialog';

export default function LeadDetailPage() {
    const { showToast } = useNotification();
  const router = useRouter();
  const pathname = usePathname();
  const { id } = useParams();
  const [lead, setLead] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isReassignModalOpen, setIsReassignModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [syncingClient, setSyncingClient] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [fieldDefs, setFieldDefs] = useState([]);
  const { user } = useAuth();
  const t = useT();
  const canPrivacy = user?.role === 'admin' || user?.role === 'md';
  const [activityTick, setActivityTick] = useState(0);
  const [loadError, setLoadError] = useState(null);
  const [files, setFiles] = useState([]);
  const [openingFile, setOpeningFile] = useState(false);

  useEffect(() => {
    fetchLeadData({ silent: false });
  }, [id]);

  const applyLeadPayload = (data) => {
    data.permissions = leadAccess(data, pathname, user);
    setLead(data);
    setActivityTick((n) => n + 1);
  };

  const fetchLeadData = async ({ silent = true } = {}) => {
    let leaving = false;
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const [res, dealsRes] = await Promise.all([
        api.get(`/leads/${id}`),
        api.get('/deals', { params: { lead_id: id } }).catch(() => ({ data: { items: [] } })),
      ]);
      const deals = dealsRes.data.items || [];
      const openDeal = deals.find((d) => d.stage_type === 'open');
      // Once a deal is open the work happens there; ?view=lead keeps the lead page for its rarer actions.
      if (!silent && openDeal && new URLSearchParams(window.location.search).get('view') !== 'lead') {
        leaving = true;
        router.replace(`${dealsHomePath(pathname)}/${openDeal.id}`);
        return;
      }
      applyLeadPayload(res.data);
      setFiles(deals);
      api.get('/custom-fields', { params: { entity_type: 'lead' } })
        .then((defsRes) => setFieldDefs(defsRes.data.items || []))
        .catch(() => setFieldDefs([]));
    } catch (err) {
      console.error("Failed to fetch lead", err);
      const detail = err.response?.data?.detail;
      setLoadError(typeof detail === 'string' ? detail : 'Could not load this lead.');
      setLead(null);
    } finally {
      if (!silent && !leaving) setLoading(false);
    }
  };

  const handleUpdateStatus = async (newStatus) => {
    try {
      await api.put(`/leads/${id}`, { status: newStatus });
      fetchLeadData();
    } catch (err) {
      alert(err.response?.data?.detail || "Could not update the status");
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Move this lead to the trash? You can restore it later.')) return;
    try {
      await api.delete(`/leads/${id}`);
      announceLeadsChanged();
      router.push(leadsHomePath(pathname));
    } catch (err) {
      alert(err.response?.data?.detail || 'Could not delete this lead');
    }
  };

  const handleReassign = async (newOwnerId) => {
    try {
      await api.put(`/leads/${id}`, { assigned_to_id: newOwnerId });
      setIsReassignModalOpen(false);
      fetchLeadData();
      announceLeadsChanged();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to reassign lead");
    }
  };

  const handleSendToPool = async () => {
    if (!window.confirm('Send this lead back to the pool? Anyone on the team can then claim it.')) return;
    try {
      await api.post(`/leads/${id}/release`);
      fetchLeadData();
      announceLeadsChanged();
    } catch (err) {
      alert(err.response?.data?.detail || 'Could not send this lead back to the pool');
    }
  };

  const handleEnsureClientRecord = async () => {
    try {
      setSyncingClient(true);
      await api.post(`/leads/${id}/convert`);
      await fetchLeadData();
    } catch (err) {
      alert(err.response?.data?.detail || "Could not create client record");
    } finally {
      setSyncingClient(false);
    }
  };

  const handleEraseLead = async () => {
    if (!window.confirm('Erase personal data on this lead? This cannot be undone.')) return;
    try {
      await api.post(`/privacy/erase/leads/${id}`);
      fetchLeadData();
    } catch (err) {
      alert(err.response?.data?.detail || 'Could not erase lead');
    }
  };

  const handleExportLead = async () => {
    try {
      const res = await api.get(`/privacy/export/leads/${id}`);
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lead-${id}-export.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err.response?.data?.detail || 'Could not export lead');
    }
  };

  const handleClaimLead = async () => {
    try {
      setClaiming(true);
      await api.post(`/leads/${id}/claim`);
      fetchLeadData();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to claim lead");
      fetchLeadData();
    } finally {
      announceLeadsChanged();
      setClaiming(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center gap-2 text-muted">
        <Loader2 size={18} className="animate-spin" /> Loading…
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="p-6 max-w-lg space-y-3">
        <p className="text-error text-sm">{loadError}</p>
        <button
          type="button"
          onClick={() => router.push(leadsHomePath(pathname))}
          className="text-sm text-accent hover:underline"
        >
          Back to leads
        </button>
      </div>
    );
  }
  if (!lead) return null;

  const clientsBase = clientsHomePath(pathname);
  const statusStr = leadStatusOf(lead);
  const isConverted = statusStr === 'Converted';
  const missingClientRecord = isConverted && lead.converted_client_id == null;
  const isSalesPage = pathname?.startsWith('/sales');
  const isOpenLead = !lead.assigned_to_id;
  const isLost = ['Lost', 'Lost Client'].includes(statusStr);
  const { canWork } = leadAccess(lead, pathname, user);
  const openFile = files.find((f) => f.stage_type === 'open');
  const shownFile = openFile || files[0];
  const fileStage = (f) => (f.stage_type === 'won' ? `${t('Closed')} · ${t('Won')}` : f.stage_type === 'lost' ? `${t('Closed')} · ${t('Lost')}` : f.stage_name);
  const canOpenFile = canWork && !openFile && !isLost && !['purchase', 'admin'].includes(String(user?.role || '').toLowerCase());

  const statusLabel = statusStr === 'Converted' ? 'Client' : statusStr;
  const statusBadge = statusStr === 'Converted' ? 'badge-success' : isLost ? 'badge-neutral' : 'badge-info';

  const moreItems = [
    ...(lead.permissions?.canReassign ? [{ label: t('Reassign Owner'), onClick: () => setIsReassignModalOpen(true) }] : []),
    ...(lead.permissions?.canSendToPool && !openFile ? [{ label: t('Back to Pool'), onClick: handleSendToPool }] : []),
    ...(canPrivacy ? [{ label: t('Export data'), onClick: handleExportLead }] : []),
    ...(canPrivacy ? [{ label: t('Erase PII'), onClick: handleEraseLead, danger: true }] : []),
    ...(canWork && !openFile ? [{ label: t('Delete'), onClick: handleDelete, danger: true }] : []),
  ];

  return ( <>
    <div className="bg-page min-h-full pb-12">

      {/* --- PAGE HEADER --- */}
      <header className="bg-surface border-b border-border">
        <div className="max-w-[90rem] px-6 pt-4 pb-5">
          <button
            type="button"
            onClick={() => router.push(leadsHomePath(pathname))}
            className="inline-flex items-center gap-1.5 -ml-1 mb-3 px-1 text-[13px] text-muted hover:text-primary rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ArrowLeft size={14} aria-hidden="true" /> {t('Back to leads')}
          </button>
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-[30px] leading-[1.1] font-semibold text-primary" style={{ letterSpacing: '-0.015em' }}>
                  {lead.name}
                </h1>
                <span className={`badge ${statusBadge}`}>{t(statusLabel)}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] text-secondary">
                {lead.company && (
                  <span className="inline-flex items-center gap-1.5"><Building2 size={14} className="text-muted" aria-hidden="true" /> {lead.company}</span>
                )}
                {lead.phone && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums"><Phone size={14} className="text-muted" aria-hidden="true" /> {lead.phone}</span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <User size={14} className="text-muted" aria-hidden="true" />
                  {lead.assigned_to_id ? lead.assignee : <span className="badge badge-warning">{t('Open to anyone')}</span>}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSalesPage && isOpenLead && (
                <button
                  onClick={handleClaimLead}
                  disabled={claiming}
                  className="btn btn-primary disabled:opacity-50"
                >
                  {claiming && <Loader2 size={14} className="animate-spin" />}
                  {t('Claim this Lead')}
                </button>
              )}
              {canWork && isLost && (
                <button type="button" onClick={() => handleUpdateStatus('Active')} className="btn btn-primary">
                  {t('Reopen Lead')}
                </button>
              )}
              {shownFile && (
                <Link href={`${dealsHomePath(pathname)}/${shownFile.id}`} className="btn btn-secondary">
                  {t('Deal')}: {fileStage(shownFile)}
                </Link>
              )}
              {canOpenFile && (
                <button type="button" onClick={() => setOpeningFile(true)} className="btn btn-primary">
                  {t('Open deal')}
                </button>
              )}
              {isConverted && lead.converted_client_id != null && (
                <Link href={`${clientsBase}/${lead.converted_client_id}`} className="btn btn-primary">
                  {t('Open client profile')}
                </Link>
              )}
              {canWork && lead.permissions?.canEdit && !openFile && (
                <Menu
                  label={t('Update Status')}
                  icon={null}
                  buttonClass="btn btn-secondary"
                  items={['Active', 'Lost'].map((status) => ({
                    label: t(status),
                    onClick: () => handleUpdateStatus(status),
                  }))}
                />
              )}
              {canWork && (
                <CallButton leadId={Number(id)} phone={lead.phone} onPlaced={() => fetchLeadData()} />
              )}
              {canWork && (
                <button type="button" onClick={() => setIsEditModalOpen(true)} className="btn btn-secondary">
                  {t('Edit')}
                </button>
              )}
              {moreItems.length > 0 && <Menu label={t('More')} items={moreItems} />}
            </div>
          </div>
        </div>
      </header>

      {missingClientRecord && (
        <div className="bg-brass-subtle border-b border-border">
          <div className="max-w-[90rem] px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2 text-[14px] text-primary">
              <AlertTriangle className="w-5 h-5 flex-shrink-0 text-warning mt-0.5" />
              <p>
                <span className="font-semibold">No client record linked.</span>{" "}
                This lead is marked converted but has no entry in Clients (often from a status-only change). Create the client record to see it under Clients.
              </p>
            </div>
            <button
              type="button"
              onClick={handleEnsureClientRecord}
              disabled={syncingClient}
              className="btn btn-primary shrink-0 disabled:opacity-60"
            >
              {syncingClient ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {syncingClient ? "Creating…" : "Create client record"}
            </button>
          </div>
        </div>
      )}

      <div className="max-w-[90rem] px-6 py-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">

        {/* --- LEFT: what has happened --- */}
        <div className="space-y-6 min-w-0">
          <LeadNotesPanel lead={lead} canAdd={canWork && lead.permissions?.canAddNote} onChanged={fetchLeadData} />
          <ActivityFeed entityType="lead" entityId={id} reloadKey={activityTick} />

          {canWork && (
            <>
              <LeadEmailPanel leadId={id} leadEmail={lead.email} hideHistory onChanged={fetchLeadData} />
              <MeetingPanel parentType="lead" parentId={id} onChanged={fetchLeadData} />
              <CallLogPanel parentType="lead" parentId={id} onChanged={fetchLeadData} />
            </>
          )}
        </div>

        {/* --- RIGHT: facts and tools --- */}
        <div className="space-y-6 min-w-0">

          <LeadDetailsPanel lead={lead} fieldDefs={fieldDefs} />
          <LeadTasksPanel lead={lead} canWork={canWork && lead.permissions?.canAddTask} onChanged={fetchLeadData} />

          {canWork && <LeadDuplicatesPanel leadId={id} onMerged={fetchLeadData} />}

          {canWork && (
            <DocumentsList
              entityType="lead"
              entityId={id}
              canDelete={true}
              canUpload={true}
            />
          )}
        </div>

      </div>
    </div>
      {openingFile && (
        <OpenFileDialog
          lead={lead}
          onClose={() => setOpeningFile(false)}
          onOpened={(deal) => {
            setOpeningFile(false);
            showToast(t('Deal opened'), 'success');
            router.replace(`${dealsHomePath(pathname)}/${deal.id}`);
          }}
        />
      )}
  <LeadEditModal
    isOpen={isEditModalOpen}
    onClose={() => setIsEditModalOpen(false)}
    onSaved={fetchLeadData}
    lead={lead}
    fieldDefs={fieldDefs}
  />
  <ReassignModal
    isOpen={isReassignModalOpen}
    onClose={() => setIsReassignModalOpen(false)}
    onReassign={handleReassign}
    currentAssigneeId={lead.assigned_to_id}
  />
  </> );
}
