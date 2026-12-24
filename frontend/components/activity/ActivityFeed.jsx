'use client';

import { useEffect, useState } from 'react';
import { Loader2, Mail, Phone, Users, StickyNote, CheckSquare, CalendarClock, MessageCircle, Pencil } from 'lucide-react';
import { formatDistanceToNow, parseISO } from 'date-fns';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import { CallStatusBadge, CallDepartmentBadge, CallDirectionIcon, formatDuration } from '../calls/CallBadges';
import CallRecordingPlayer from '../calls/CallRecordingPlayer';
import CallStatusPicker from '../calls/CallStatusPicker';
import EmailAttachments from '../email/EmailAttachments';

const KIND_LABEL = {
  email: 'Email',
  call: 'Call',
  meeting: 'Meeting',
  note: 'Note',
  task: 'Task',
  follow_up: 'Follow-up',
  whatsapp: 'WhatsApp',
  audit: 'Update',
};

function formatWhen(iso) {
  if (!iso) return '';
  try {
    const d = parseISO(iso);
    return Number.isNaN(d.getTime()) ? iso : formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return iso;
  }
}

function ivrCallLine(call, t) {
  if (call.status === 'answered') return call.agent_name ? `${t('Answered by')} ${call.agent_name}` : t('Answered');
  if (call.status === 'missed') return t('No one answered');
  if (call.status === 'abandoned') return t('Hung up in the menu');
  if (call.status === 'live') return t('Call in progress');
  return null;
}

const KIND_ICON = {
  email: Mail,
  call: Phone,
  meeting: Users,
  note: StickyNote,
  task: CheckSquare,
  follow_up: CalendarClock,
  whatsapp: MessageCircle,
  audit: Pencil,
};

function CallRecord({ call, t }) {
  const line = ivrCallLine(call, t);
  const dir = call.direction === 'outbound' ? 'Outgoing call' : 'Incoming call';
  return (
    <div className="mt-2 rounded-lg bg-surface-elevated px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <CallDirectionIcon call={call} size={18} />
        <span className="text-[14px] font-medium text-primary">{t(dir)}</span>
        <CallDepartmentBadge department={call.department} />
        <CallStatusBadge status={call.status} />
        {call.duration_seconds != null && (
          <span className="ml-auto text-[14px] tabular-nums text-secondary" title={t('Duration')}>
            {formatDuration(call.duration_seconds)}
          </span>
        )}
      </div>
      {line && <p className="mt-1.5 text-[13px] text-secondary pl-[30px]">{line}</p>}
      {call.has_recording && <div className="mt-2 pl-[30px]"><CallRecordingPlayer call={call} /></div>}
    </div>
  );
}

export default function ActivityFeed({ entityType, entityId, reloadKey }) {
  const t = useT();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [callsById, setCallsById] = useState({});

  useEffect(() => {
    if (!entityType || !entityId) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    const keepCalls = (res) => {
      if (!cancelled) {
        setCallsById((prev) => ({ ...prev, ...Object.fromEntries((res.data.items || []).map((c) => [c.id, c])) }));
      }
    };
    api
      .get(`/timeline/${entityType}/${entityId}`, { params: { limit: 200 } })
      .then((res) => {
        if (cancelled) return;
        setItems(res.data.items || []);
        if (res.data.lead_id) {
          api.get('/calls', { params: { lead_id: res.data.lead_id, limit: 200 } }).then(keepCalls).catch(() => {});
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const detail = err.response?.data?.detail;
          setError(typeof detail === 'string' ? detail : 'Unable to load activity');
          setItems([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    api
      .get('/calls', { params: { [`${entityType}_id`]: entityId, limit: 200 } })
      .then(keepCalls)
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [entityType, entityId, reloadKey]);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="text-[16px] font-semibold text-primary">{t('Activity')}</h2>
      </div>
      <div className="px-5 py-4">
        {loading && items.length === 0 && (
          <p className="text-[13px] text-muted flex items-center gap-2">
            <Loader2 size={14} className="animate-spin" /> {t('Loading activity…')}
          </p>
        )}
        {error && <p className="text-[13px] text-error">{error}</p>}
        {!loading && !error && items.length === 0 && (
          <p className="text-[14px] text-muted py-6 text-center">{t('No activity yet. Notes, calls, emails and tasks for this record appear here.')}</p>
        )}
        {!error && items.length > 0 && (
          <ol className="relative">
            <span aria-hidden="true" className="absolute left-[13px] top-3 bottom-3 w-px bg-border" />
            {items.map((item) => {
              const Icon = KIND_ICON[item.kind] || Pencil;
              const call = item.kind === 'call' ? callsById[item.source_id] : null;
              const isRecord = !!call?.status;
              return (
                <li key={item.id} className="relative flex gap-3.5 pb-5 last:pb-0">
                  <span className="relative z-10 grid place-items-center h-[27px] w-[27px] shrink-0 rounded-full bg-surface border border-border text-muted">
                    <Icon size={13} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 -mt-0.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-[14px] font-medium text-primary">{item.title}</p>
                      <time className="text-[13px] text-muted shrink-0">{formatWhen(item.occurred_at)}</time>
                    </div>
                    <p className="text-[13px] text-muted">
                      {t(KIND_LABEL[item.kind] || item.kind)}
                      {item.from_lead && <> · {t('From the lead')}</>}
                    </p>
                    {item.kind === 'email' && item.cc_emails?.length > 0 && (
                      <p className="text-[13px] text-muted">{t('Cc')}: {item.cc_emails.join(', ')}</p>
                    )}
                    {isRecord ? (
                      <CallRecord call={call} t={t} />
                    ) : (
                      <>
                        {item.body && <p className="mt-1 text-[14px] text-secondary whitespace-pre-wrap">{item.body}</p>}
                        {call?.has_recording && <div className="mt-2"><CallRecordingPlayer call={call} /></div>}
                      </>
                    )}
                    {item.kind === 'call' && item.direction === 'outbound' && (
                      <CallStatusPicker callId={item.source_id} value={item.call_status} />
                    )}
                    {item.kind === 'email' && <EmailAttachments files={item.attachments} />}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
