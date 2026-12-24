'use client';

import { useState } from 'react';
import { Clock, Loader2, PlusCircle } from 'lucide-react';
import api from '../../services/api';
import { formatDistanceToTaskDue } from '../../lib/taskDue';
import { useT } from '../../contexts/LocaleContext';

function tomorrow() {
  const d = new Date(Date.now() + 86400000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function LeadTasksPanel({ lead, canWork, onChanged }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(tomorrow());
  const [saving, setSaving] = useState(false);
  const [doneId, setDoneId] = useState(null);
  const [error, setError] = useState('');
  const openTasks = (lead.tasks || []).filter((task) => task.status !== 'Completed');

  const complete = async (taskId) => {
    setDoneId(taskId);
    setError('');
    try {
      await api.post(`/tasks/${taskId}/complete`);
      if (onChanged) await onChanged();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not update the task.'));
    } finally {
      setDoneId(null);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError('');
    try {
      await api.post('/tasks', { title: title.trim(), lead_id: Number(lead.id), due_date: due || null, priority: 'medium' });
      setTitle('');
      setDue(tomorrow());
      setAdding(false);
      if (onChanged) await onChanged();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not add the task.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="text-[16px] font-semibold text-primary">{t('Tasks')}</h2>
        <span className="text-[13px] text-muted tabular-nums">{openTasks.length} {t('open')}</span>
      </div>
      <div className="px-3 py-2">
        {openTasks.map((task) => (
          <div key={task.id} className="flex items-start gap-3 px-2 py-2 rounded-md hover:bg-surface-elevated">
            <button
              type="button"
              disabled={!canWork || doneId === task.id}
              onClick={() => complete(task.id)}
              title={t('Mark as completed')}
              aria-label={`${t('Mark as completed')}: ${task.title}`}
              className="mt-0.5 w-4 h-4 shrink-0 rounded border border-border-strong hover:border-success hover:bg-success/10 transition-colors disabled:opacity-50"
            />
            <div className="flex-1 min-w-0">
              <p className="text-[14px] text-primary">{task.title}</p>
              <p className={`mt-0.5 text-[13px] flex items-center gap-1 ${task.due_date ? 'text-warning' : 'text-muted'}`}>
                <Clock size={12} aria-hidden="true" />
                {task.due_date ? (formatDistanceToTaskDue(task.due_date, { addSuffix: true }) || task.due_date) : t('No date')}
              </p>
            </div>
          </div>
        ))}
        {openTasks.length === 0 && !adding && (
          <p className="text-[14px] text-muted px-2 py-3">{t('No pending tasks')}</p>
        )}
        {error && <p role="alert" className="px-2 py-1 text-[13px] text-error">{error}</p>}
        {canWork && adding && (
          <form onSubmit={add} className="space-y-2 px-2 py-2">
            <label className="block">
              <span className="sr-only">{t('Task')}</span>
              <input
                type="text"
                required
                maxLength={255}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('What needs doing?')}
                className="input"
                autoFocus
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[13px] text-muted">{t('Due date')}</span>
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="input" />
            </label>
            <div className="flex gap-2">
              <button type="submit" disabled={saving || !title.trim()} className="btn btn-primary disabled:opacity-50">
                {saving && <Loader2 size={14} className="animate-spin" />}
                {t('Add Task')}
              </button>
              <button type="button" onClick={() => { setAdding(false); setTitle(''); }} className="btn btn-ghost">{t('Cancel')}</button>
            </div>
          </form>
        )}
        {canWork && !adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="w-full h-9 mt-1 text-[14px] text-accent hover:bg-surface-elevated rounded-md flex items-center justify-center gap-1.5"
          >
            <PlusCircle size={14} aria-hidden="true" /> {t('Add Task')}
          </button>
        )}
      </div>
    </section>
  );
}
