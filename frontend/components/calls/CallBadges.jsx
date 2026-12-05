'use client';

import { useT } from '../../contexts/LocaleContext';

const STATUS_STYLE = {
  answered: 'badge-success',
  missed: 'badge-error',
  abandoned: 'badge-warning',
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
      {status === 'live' && <span className="w-1.5 h-1.5 rounded-full bg-info animate-pulse" />}
      {t(STATUS_LABEL[status])}
    </span>
  );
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
