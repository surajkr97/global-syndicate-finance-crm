'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useParams, usePathname } from 'next/navigation';
import {
  ArrowLeft,
  Phone,
  Clock,
  Building2,
  User,
  ChevronDown,
  PlusCircle,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { formatDistanceToTaskDue } from '../../lib/taskDue';
import { clientsHomePath, dealsHomePath, leadsHomePath } from '../../lib/leadsPaths';
import { announceLeadsChanged } from '../../lib/useLiveRefresh';
import api from '../../services/api';
import { useNotification } from '../../contexts/NotificationContext';
import { useAuth } from '../../contexts/AuthContext';
import { useT } from '../../contexts/LocaleContext';
import Menu from '../ui/Menu';
import TaskModal from './TaskModal';
import NoteModal from './NoteModal';
import ReassignModal from './ReassignModal';
import LeadEditModal from './LeadEditModal';
import DocumentsList from '../documents/DocumentsList';
import LeadEmailPanel from './LeadEmailPanel';
import LeadTagsPanel from './LeadTagsPanel';
import LeadDuplicatesPanel from './LeadDuplicatesPanel';
import MeetingCallPanel from '../activity/MeetingCallPanel';
import CallButton from '../telephony/CallButton';
import ActivityFeed from '../activity/ActivityFeed';
import ScoreBadge from '../ScoreBadge';
import OpenFileDialog from './OpenFileDialog';

export default function LeadDetailPage() {
    const { showToast } = useNotification();
  const router = useRouter();
  const pathname = usePathname();
  const { id } = useParams();
  const [lead, setLead] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [isReassignModalOpen, setIsReassignModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [syncingClient, setSyncingClient] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [fieldDefs, setFieldDefs] = useState([]);
  const [customDraft, setCustomDraft] = useState({});
  const [savingFields, setSavingFields] = useState(false);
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
    const isManager = pathname.startsWith('/manager');
    const isMd = pathname.startsWith('/md');
    const isConvertedStatus = ['Converted'].includes(data.status);
    const canReassign = !isConvertedStatus && (isMd || isManager);
    data.permissions = {
      canEdit: !['Converted', 'Lost', 'Lost Client'].includes(data.status),
      canConvert: !['Converted', 'Lost', 'Lost Client'].includes(data.status),
      canAddTask: true,
      canAddNote: true,
      canReassign,
      canSendToPool: canReassign && !!data.assigned_to_id
    };
    setLead(data);
    setCustomDraft(data.custom_fields || {});
    setActivityTick((n) => n + 1);
  };

  const fetchLeadData = async ({ silent = true } = {}) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const res = await api.get(`/leads/${id}`);
      applyLeadPayload(res.data);
      api.get('/deals', { params: { lead_id: id } })
        .then((dealsRes) => setFiles(dealsRes.data.items || []))
        .catch(() => setFiles([]));
      api.get('/custom-fields', { params: { entity_type: 'lead' } })
        .then((defsRes) => setFieldDefs(defsRes.data.items || []))
        .catch(() => setFieldDefs([]));
    } catch (err) {
      console.error("Failed to fetch lead", err);
      const detail = err.response?.data?.detail;
      setLoadError(typeof detail === 'string' ? detail : 'Could not load this lead.');
      setLead(null);
    } finally {
      if (!silent) setLoading(false);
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

  const handleConvert = async () => {
    if (!window.confirm("Convert this lead to a formal client?")) return;
    try {
      await api.post(`/leads/${id}/convert`);
      showToast('Lead converted to a client', 'success');
      router.push(`${clientsHomePath(pathname)}`);
    } catch (err) {
      alert(err.response?.data?.detail || "Conversion failed");
      console.error("Conversion failed", err);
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

  const handleEnrichLead = async () => {
    try {
      setEnriching(true);
      const res = await api.post(`/leads/${id}/enrich`);
      setLead((prev) => (prev ? { ...prev, ...res.data } : prev));
      await fetchLeadData({ silent: true });
    } catch (err) {
      alert(err.response?.data?.detail || 'Could not fill company details from the domain');
    } finally {
      setEnriching(false);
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
  const statusStr = typeof lead.status === 'string' ? lead.status : lead.status?.value ?? String(lead.status);
  const isConverted = statusStr === 'Converted';
  const missingClientRecord = isConverted && lead.converted_client_id == null;
  const isSalesPage = pathname?.startsWith('/sales');
  const isOpenLead = !lead.assigned_to_id;
  const isLost = ['Lost', 'Lost Client'].includes(statusStr);
  // A rep works only on leads they own; the API refuses the rest, so don't offer those buttons.
  const canWork = !isSalesPage || Number(lead.assigned_to_id) === Number(user?.id);
  const openFile = files.find((f) => f.stage_type === 'open');
  const shownFile = openFile || files[0];
  const fileStage = (f) => (f.stage_type === 'won' ? `${t('Closed')} · ${t('Won')}` : f.stage_type === 'lost' ? `${t('Closed')} · ${t('Lost')}` : f.stage_name);
  const canOpenFile = canWork && !openFile && !isLost && !['purchase', 'admin'].includes(String(user?.role || '').toLowerCase());

  const openTasks = (lead.tasks || []).filter((task) => task.status !== 'Completed');
  const followUp = lead.next_task ? (() => { try { return format(parseISO(lead.next_task), 'd MMM yyyy'); } catch { return lead.next_task; } })() : null;
  const dateText = (iso) => { try { return iso ? format(parseISO(iso), 'd MMM yyyy') : null; } catch { return iso; } };
  const lastContact = lead.last_contacted_at ? formatDistanceToNow(parseISO(lead.last_contacted_at), { addSuffix: true }) : null;
  const statusLabel = statusStr === 'Converted' ? 'Client' : statusStr;
  const statusBadge = statusStr === 'Converted' ? 'badge-success' : isLost ? 'badge-neutral' : 'badge-info';

  const moreItems = [
    ...(canWork && !lead.enriched_at ? [{ label: enriching ? t('Filling…') : t('Fill from domain'), onClick: handleEnrichLead, disabled: enriching }] : []),
    ...(lead.permissions?.canReassign ? [{ label: t('Reassign Owner'), onClick: () => setIsReassignModalOpen(true) }] : []),
    ...(lead.permissions?.canSendToPool ? [{ label: t('Back to Pool'), onClick: handleSendToPool }] : []),
    ...(canPrivacy ? [{ label: t('Export data'), onClick: handleExportLead }] : []),
    ...(canPrivacy ? [{ label: t('Erase PII'), onClick: handleEraseLead, danger: true }] : []),
    ...(canWork ? [{ label: t('Delete'), onClick: handleDelete, danger: true }] : []),
  ];

  const facts = [
    [t('Phone'), lead.phone],
    [t('Email'), lead.email ? <a href={`mailto:${lead.email}`} className="text-accent hover:underline break-all">{lead.email}</a> : null],
    [t('Company'), lead.company],
    [t('Interested in'), lead.service_type || t('General enquiry')],
    [t('Source'), lead.source || t('Direct')],
    ...fieldDefs
      .filter((f) => lead.custom_fields?.[f.field_key])
      .map((f) => [f.name, f.field_type === 'date' ? dateText(lead.custom_fields[f.field_key]) : lead.custom_fields[f.field_key]]),
    [t('Owner'), lead.assigned_to_id ? lead.assignee : <span className="badge badge-warning">{t('Open to anyone')}</span>],
    [t('Next follow-up'), followUp],
    [t('Last contacted'), lastContact],
    [t('Added on'), dateText(lead.created_at)],
    [t('Website'), lead.website],
    [t('Industry'), lead.industry],
    [t('LinkedIn'), lead.linkedin_url ? <a href={lead.linkedin_url} className="text-accent hover:underline break-all" target="_blank" rel="noreferrer">{lead.linkedin_url}</a> : null],
    [t('Lead number'), `#${lead.id}`],
  ].filter(([, v]) => v);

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
                <ScoreBadge entity="leads" id={id} score={lead.score} />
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
                  {t('Loan file')}: {fileStage(shownFile)}
                </Link>
              )}
              {canOpenFile && (
                <button type="button" onClick={() => setOpeningFile(true)} className="btn btn-primary">
                  {t('Open file')}
                </button>
              )}
              {canWork && lead.permissions?.canConvert && (
                <button onClick={handleConvert} className="btn btn-primary">
                  {t('Convert to Client')}
                </button>
              )}
              {isConverted && lead.converted_client_id != null && (
                <Link href={`${clientsBase}/${lead.converted_client_id}`} className="btn btn-primary">
                  {t('Open client profile')}
                </Link>
              )}
              {canWork && lead.permissions?.canEdit && (
                <Menu
                  label={t('Update Status')}
                  icon={null}
                  buttonClass="btn btn-secondary"
                  items={['Active', 'Lost', 'Convert to Client'].map((status) => ({
                    label: status === 'Convert to Client' ? t(status) : t(status),
                    onClick: () => (status === 'Convert to Client' ? handleConvert() : handleUpdateStatus(status)),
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
                This lead is marked converted but has no entry in Clients (often from a status-only change). Create the record to use the Clients area and invoices.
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
          <section className="panel">
            <div className="panel-head">
              <h2 className="text-[16px] font-semibold text-primary">{t('Notes')}</h2>
              {canWork && lead.permissions?.canAddNote && (
                <button onClick={handleAddNote} className="text-[14px] text-accent hover:underline">{t('Add Note')}</button>
              )}
            </div>
            <div className="px-5 py-4 space-y-4">
              {lead.notes && (
                <div>
                  <p className="text-[14px] text-primary leading-relaxed whitespace-pre-wrap">{lead.notes}</p>
                  <p className="mt-1 text-[13px] text-muted">{t('Added when the lead came in')}</p>
                </div>
              )}
              {lead.notes_list?.map((note) => (
                <div key={note.id} className={lead.notes ? 'pt-4 border-t border-border-subtle' : ''}>
                  <p className="text-[14px] text-primary leading-relaxed whitespace-pre-wrap">{note.content}</p>
                  <p className="mt-1 text-[13px] text-muted">
                    {note.created_by_name || 'System'}, {note.created_at ? (() => { try { return formatDistanceToNow(parseISO(note.created_at), { addSuffix: true }); } catch { return note.created_at; } })() : '—'}
                  </p>
                </div>
              ))}
              {!lead.notes && (!lead.notes_list || lead.notes_list.length === 0) && (
                <p className="text-[14px] text-muted py-2">{t('No notes yet.')}</p>
              )}
            </div>
          </section>

          <ActivityFeed entityType="lead" entityId={id} reloadKey={activityTick} />

          {canWork && (
            <>
              <MeetingCallPanel parentType="lead" parentId={id} onChanged={fetchLeadData} hideHistory />
              <LeadEmailPanel leadId={id} leadEmail={lead.email} hideHistory onChanged={fetchLeadData} />
            </>
          )}
        </div>

        {/* --- RIGHT: facts and tools --- */}
        <div className="space-y-6 min-w-0">

          <section className="panel">
            <div className="panel-head">
              <h2 className="text-[16px] font-semibold text-primary">{t('Lead details')}</h2>
            </div>
            <dl className="px-5 py-1">
              {facts.map(([label, value], i) => (
                <div key={`${i}-${label}`} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 py-2.5 border-b border-border-subtle last:border-b-0 text-[14px]">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-primary break-words">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2 className="text-[16px] font-semibold text-primary">{t('Tasks')}</h2>
              <span className="text-[13px] text-muted tabular-nums">{openTasks.length} {t('open')}</span>
            </div>
            <div className="px-3 py-2">
              {openTasks.map((task) => (
                <div key={task.id} className="flex items-start gap-3 px-2 py-2 rounded-md hover:bg-surface-elevated">
                  <button
                    disabled={!canWork}
                    onClick={async () => {
                      try {
                        await api.post(`/tasks/${task.id}/complete`);
                        fetchLeadData();
                      } catch (err) { console.error(err); }
                    }}
                    title="Mark as completed"
                    aria-label={`${t('Mark as completed')}: ${task.title}`}
                    className="mt-0.5 w-4 h-4 shrink-0 rounded border border-border-strong hover:border-success hover:bg-success/10 transition-colors"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] text-primary">{task.title}</p>
                    {(task.status === 'Open' || task.status === 'Pending') && (
                      <p className={`mt-0.5 text-[13px] flex items-center gap-1 ${task.due_date ? 'text-warning' : 'text-muted'}`}>
                        <Clock size={12} aria-hidden="true" /> {task.due_date ? (formatDistanceToTaskDue(task.due_date, { addSuffix: true }) || task.due_date) : t('No date')}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {openTasks.length === 0 && (
                <p className="text-[14px] text-muted px-2 py-3">{t('No pending tasks')}</p>
              )}
              {canWork && lead.permissions?.canAddTask && (
                <button onClick={async () => {
                  const title = window.prompt('Task title:');
                  if (!title) return;
                  const dueDate = window.prompt('Due date (YYYY-MM-DD):', new Date(Date.now() + 86400000).toISOString().split('T')[0]);
                  if (!dueDate) return;
                  try {
                    await api.post('/tasks', { title, lead_id: parseInt(id), due_date: dueDate, priority: 'medium' });
                    fetchLeadData();
                  } catch (err) { alert(err.response?.data?.detail || 'Failed to add task'); }
                }} className="w-full h-9 mt-1 text-[14px] text-accent hover:bg-surface-elevated rounded-md flex items-center justify-center gap-1.5">
                  <PlusCircle size={14} aria-hidden="true" /> {t('Add Task')}
                </button>
              )}
            </div>
          </section>

          {canWork && (
            <>
              <LeadDuplicatesPanel leadId={id} onMerged={fetchLeadData} />
              <LeadTagsPanel leadId={id} tags={lead.tags} onChanged={fetchLeadData} />
            </>
          )}

          {canWork && (
            <DocumentsList
              entityType="lead"
              entityId={id}
              canDelete={true}
              canUpload={true}
            />
          )}

          {fieldDefs.length > 0 && (
            <section className="panel">
              <button
                type="button"
                onClick={() => setIsDetailsOpen(!isDetailsOpen)}
                aria-expanded={isDetailsOpen}
                className="w-full flex items-center justify-between px-5 py-3.5 text-left hover:bg-surface-elevated"
              >
                <span className="text-[16px] font-semibold text-primary">{t('Custom fields')}</span>
                <ChevronDown size={16} className={`text-muted transition-transform ${isDetailsOpen ? 'rotate-180' : ''}`} />
              </button>
              {isDetailsOpen && (
                <div className="px-5 pb-5 pt-3 border-t border-border-subtle space-y-3">
                  {fieldDefs.map((f) => (
                    <label key={f.id} className="block">
                      <span className="block text-[13px] text-muted mb-1">{f.name}</span>
                      {f.field_type === 'picklist' ? (
                        <select
                          value={customDraft[f.field_key] || ''}
                          onChange={(e) => setCustomDraft({ ...customDraft, [f.field_key]: e.target.value })}
                          className="input"
                        >
                          <option value="">Select</option>
                          {(f.options || []).map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : 'text'}
                          value={customDraft[f.field_key] || ''}
                          onChange={(e) => setCustomDraft({ ...customDraft, [f.field_key]: e.target.value })}
                          className="input"
                        />
                      )}
                    </label>
                  ))}
                  {canWork && lead.permissions?.canEdit && (
                    <button
                      type="button"
                      disabled={savingFields}
                      onClick={async () => {
                        setSavingFields(true);
                        try {
                          await api.patch(`/leads/${id}`, { custom_fields: customDraft });
                          await fetchLeadData();
                        } catch (err) {
                          alert(err.response?.data?.detail || 'Could not save fields');
                        } finally {
                          setSavingFields(false);
                        }
                      }}
                      className="btn btn-primary disabled:opacity-50"
                    >
                      {savingFields ? 'Saving…' : 'Save fields'}
                    </button>
                  )}
                </div>
              )}
            </section>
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
            showToast(t('Loan file opened at Documents Received'), 'success');
            setFiles((prev) => [deal, ...prev]);
            setActivityTick((n) => n + 1);
          }}
        />
      )}
      <TaskModal
    isOpen={isTaskModalOpen}
    onClose={() => setIsTaskModalOpen(false)}
    onRefresh={fetchLeadData}
    currentLeadId={id}
  />
  <NoteModal
    isOpen={isNoteModalOpen}
    onClose={() => setIsNoteModalOpen(false)}
    onRefresh={fetchLeadData}
    endpoint={`/leads/${id}/notes`}
  />
  <LeadEditModal
    isOpen={isEditModalOpen}
    onClose={() => setIsEditModalOpen(false)}
    onSaved={fetchLeadData}
    lead={lead}
  />
  <ReassignModal
    isOpen={isReassignModalOpen}
    onClose={() => setIsReassignModalOpen(false)}
    onReassign={handleReassign}
    currentAssigneeId={lead.assigned_to_id}
  />
  </> );
}
