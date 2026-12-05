'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import api from '../../../services/api';
import { format, isPast, isToday, parseISO, compareAsc, differenceInDays } from 'date-fns';
import { useT } from '../../../contexts/LocaleContext';
import Segmented from '../../../components/ui/Segmented';
import { CheckCircle2, ChevronRight } from 'lucide-react';

export default function FollowUps() {
  const t = useT();
  const [followUps, setFollowUps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // all, today, overdue, pending

  useEffect(() => {
    fetchFollowUps();
  }, [filter]);

  const fetchFollowUps = async () => {
    setLoading(true);
    try {
      let response;
      if (filter === 'today') {
        response = await api.get('/follow-ups/today');
      } else if (filter === 'overdue') {
        response = await api.get('/follow-ups/overdue');
      } else {
        const params = filter === 'pending' ? { status: 'Pending' } : {};
        response = await api.get('/follow-ups', { params });
      }
      const data = response.data?.items ?? response.data?.follow_ups ?? (Array.isArray(response.data) ? response.data : []);
      setFollowUps(data);
    } catch (error) {
      console.error('Failed to fetch follow-ups:', error);
    } finally {
      setTimeout(() => setLoading(false), 300);
    }
  };

  const handleStatusChange = async (id, newStatus) => {
    try {
      setFollowUps(prev => prev.map(item =>
        item.id === id ? { ...item, status: newStatus } : item
      ));
      await api.put(`/follow-ups/${id}`, { status: newStatus });
    } catch (error) {
      console.error('Failed to update follow-up:', error);
      fetchFollowUps(); // Revert on failure
    }
  };

  // --- CLIENT-SIDE GROUPING & COUNTS ---
  const groupedData = useMemo(() => {
    if (!followUps) return { overdue: [], today: [], upcoming: [], completed: [], counts: {} };

    const groups = {
      overdue: [],
      today: [],
      upcoming: [],
      completed: []
    };

    const safeParse = (s) => {
      if (!s) return null;
      try {
        const d = parseISO(s);
        return isNaN(d.getTime()) ? null : d;
      } catch {
        return null;
      }
    };

    followUps.forEach(item => {
      const date = safeParse(item.scheduled_date);
      if (item.status === 'Completed' || item.status === 'Missed') {
        groups.completed.push(item);
      } else if (date && isPast(date) && !isToday(date)) {
        groups.overdue.push(item);
      } else if (date && isToday(date)) {
        groups.today.push(item);
      } else if (date) {
        groups.upcoming.push(item);
      } else {
        groups.upcoming.push(item);
      }
    });

    const sortByDate = (a, b) => {
      const da = safeParse(a.scheduled_date)?.getTime() ?? 0;
      const db = safeParse(b.scheduled_date)?.getTime() ?? 0;
      return da - db;
    };
    groups.overdue.sort(sortByDate);
    groups.today.sort((a, b) => (a.scheduled_time || '').localeCompare(b.scheduled_time || ''));
    groups.upcoming.sort(sortByDate);
    groups.completed.sort((a, b) => sortByDate(b, a));

    return { ...groups };
  }, [followUps]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div role="status" aria-label={t('Loading')} className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const hasFollowUps = followUps.length > 0;
  const sections = [
    { key: 'overdue', title: 'Overdue', items: groupedData.overdue, dot: 'bg-error' },
    { key: 'today', title: 'Due today', items: groupedData.today, dot: 'bg-accent' },
    { key: 'upcoming', title: 'Coming up', items: groupedData.upcoming, dot: 'bg-border-strong' },
    { key: 'completed', title: 'Done recently', items: groupedData.completed, dot: 'bg-success' },
  ].filter((section) => section.items.length > 0);

  return (
    <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('Follow-ups')}</h1>
          <p className="page-subtitle">{t('Calls and messages you promised to make, by date')}</p>
        </div>
        <Segmented
          label={t('Filter follow-ups')}
          value={filter}
          onChange={setFilter}
          options={[
            { id: 'all', label: t('All') },
            { id: 'today', label: t('Today') },
            { id: 'overdue', label: t('Overdue') },
          ]}
        />
      </div>

      <div className="page-body space-y-6">
        {!hasFollowUps ? (
          <EmptyState t={t} />
        ) : (
          sections.map((section) => (
            <section key={section.key} aria-label={t(section.title)}>
              <h2 className="flex items-center gap-2 mb-2 text-[15px] font-semibold text-primary">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${section.dot}`} />
                {t(section.title)}
                <span className="text-[13px] font-normal text-muted tabular-nums">{section.items.length}</span>
              </h2>
              <div className="panel divide-y divide-border-subtle">
                {section.items.map((item) => (
                  <FollowUpRow key={item.id} item={item} type={section.key} onStatusChange={handleStatusChange} t={t} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function FollowUpRow({ item, type, onStatusChange, t }) {
  const isCompleted = type === 'completed';
  const isOverdue = type === 'overdue';
  const isTodayDate = type === 'today';

  const date = item.scheduled_date ? (() => { try { const d = parseISO(item.scheduled_date); return isNaN(d.getTime()) ? null : d; } catch { return null; } })() : null;
  const overdueDays = isOverdue && date ? differenceInDays(new Date(), date) : 0;
  const whenText = isTodayDate ? t('Today') : (date ? format(date, 'd MMM') : (item.scheduled_date || '—'));

  return (
    <div className="group flex items-center gap-4 px-5 min-h-[56px] py-2 hover:bg-surface-elevated">
      <button
        type="button"
        onClick={() => onStatusChange(item.id, isCompleted ? 'Pending' : 'Completed')}
        aria-label={isCompleted ? t('Mark as pending') : t('Mark as done')}
        className={`w-5 h-5 shrink-0 rounded-full border flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
          isCompleted ? 'bg-success border-success text-white' : 'border-border-strong hover:border-accent text-transparent hover:text-accent'
        }`}
      >
        <CheckCircle2 size={12} fill="currentColor" aria-hidden="true" />
      </button>

      <div className="flex-1 min-w-0">
        <p className={`text-[14px] truncate ${isCompleted ? 'line-through text-muted' : 'text-primary font-medium'}`}>
          {item.notes || t('Contact lead')}
        </p>
        <p className="flex items-center gap-2 text-[13px] text-muted truncate">
          {item.channel && <span className="badge badge-neutral capitalize">{t(item.channel)}</span>}
          {item.lead_name && (
            <Link href={`/sales/leads/${item.lead_id}`} className="text-secondary hover:text-accent hover:underline truncate">{item.lead_name}</Link>
          )}
        </p>
      </div>

      {isOverdue && overdueDays > 0 && (
        <span className="badge badge-error shrink-0">{overdueDays} {t(overdueDays === 1 ? 'day late' : 'days late')}</span>
      )}
      <span className="text-[14px] text-secondary tabular-nums shrink-0 text-right min-w-[88px]">
        {whenText}
        {item.scheduled_time && <span className="block text-[13px] text-muted">{item.scheduled_time}</span>}
      </span>
      <Link href={`/sales/leads/${item.lead_id}`} aria-label={t('Open lead')} className="p-1.5 rounded text-muted hover:text-accent shrink-0">
        <ChevronRight size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}

function EmptyState({ t }) {
  return (
    <div className="panel flex flex-col items-center justify-center py-16 text-center">
      <CheckCircle2 size={22} className="text-success mb-3" aria-hidden="true" />
      <h3 className="text-[15px] font-medium text-primary">{t('All clear')}</h3>
      <p className="text-[14px] text-muted max-w-[260px] mt-1">{t('No follow-ups need attention in this view.')}</p>
    </div>
  );
}
