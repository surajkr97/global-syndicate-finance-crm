'use client';

import { PhoneIncoming, PhoneOutgoing, PhoneMissed, PhoneOff } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';

const STATUS_STYLE = {
  answered: 'badge-success',
  missed: 'badge-error',
  abandoned: 'badge-neutral',
  live: 'badge-info',
};

const STATUS_LABEL = {
  answered: 'Answered',
  missed: 'Missed',
  abandoned: 'Abandoned',
  live: 'Live',
};

const DEPARTMENT_LABEL = { sales: 'Sales', support: 'Support' };

export function CallStatusBadge({ status }) {
  const t = useT();
  if (!status || !STATUS_LABEL[status]) return null;
  return (
    <span className={`badge ${STATUS_STYLE[status]} gap-1.5`}>
      {status === 'live' && <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse motion-reduce:animate-none" />}
      {t(STATUS_LABEL[status])}
    </span>
  );
}

export function CallDirectionIcon({ call, size = 16 }) {
  const t = useT();
  let Icon = call.direction === 'outbound' ? PhoneOutgoing : PhoneIncoming;
  let tone = 'text-muted';
  let label = call.direction === 'outbound' ? 'Outbound' : 'Inbound';
  if (call.status === 'missed') { Icon = PhoneMissed; tone = 'text-error'; label = 'Missed'; }
  else if (call.status === 'abandoned') { Icon = PhoneOff; label = 'Abandoned'; }
  else if (call.status === 'answered') tone = 'text-success';
  else if (call.status === 'live') tone = 'text-accent';
  return <Icon size={size} strokeWidth={1.75} className={`${tone} shrink-0`} role="img" aria-label={t(label)} />;
}

export function CallDepartmentBadge({ department }) {
  const t = useT();
  if (!department || !DEPARTMENT_LABEL[department]) return null;
  return <span className="badge badge-neutral">{t(DEPARTMENT_LABEL[department])}</span>;
}

export function formatDuration(seconds) {
  if (seconds == null) return '–';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
