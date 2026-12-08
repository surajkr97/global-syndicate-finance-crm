'use client';

import { useState, useEffect } from 'react';
import { Plus, Check, X } from 'lucide-react';
import Tabs from '../../../components/ui/Tabs';
import { startOfDay, isPast, isSameDay, isFuture } from 'date-fns';
import { parseTaskDueDate } from '../../../lib/taskDue';
import api from '../../../services/api';

export default function ManagerTasksPage() {
    const [activeTab, setActiveTab] = useState('all');
    const [tasks, setTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showCreate, setShowCreate] = useState(false);
    const [creating, setCreating] = useState(false);
    const [teamMembers, setTeamMembers] = useState([]);
    const [form, setForm] = useState({ title: '', assignee_id: '', due_date: '', priority: 'medium' });

    useEffect(() => {
        fetchTasks();
        fetchTeam();
    }, []);

    const fetchTasks = async () => {
        try {
            const res = await api.get('/tasks/list');
            const raw = res.data?.items ?? res.data;
            setTasks(Array.isArray(raw) ? raw : []);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const fetchTeam = async () => {
        try {
            const res = await api.get('/manager/monitoring');
            setTeamMembers(res.data?.team_members || []);
        } catch (err) {
            console.error(err);
        }
    };

    const handleCreate = async (e) => {
        e.preventDefault();
        if (!form.title.trim() || !form.assignee_id || !form.due_date) return;
        setCreating(true);
        try {
            await api.post(`/manager/tasks?title=${encodeURIComponent(form.title)}&assignee_id=${form.assignee_id}&due_date=${form.due_date}&priority=${form.priority}`);
            setShowCreate(false);
            setForm({ title: '', assignee_id: '', due_date: '', priority: 'medium' });
            fetchTasks();
        } catch (err) {
            alert(err.response?.data?.detail || 'Failed to create task');
        } finally {
            setCreating(false);
        }
    };

    const toggleTask = async (id) => {
        const task = tasks.find(t => t.id === id);
        if (!task) return;

        const isCompleted = (task.status || '').toLowerCase() === 'completed';
        const nextStatus = isCompleted ? 'Pending' : 'Completed';

        try {
            await api.put(`/tasks/${id}`, { status: nextStatus });
            await fetchTasks(); // re-sync from backend so refresh shows correct state
        } catch (err) {
            alert(err.response?.data?.detail || 'Failed to update task');
            console.error(err);
        }
    };

    const getTasksForTab = () => {
        if (!tasks.length) return [];
        
        if (activeTab === 'all') return tasks.filter(t => (t.status || '').toLowerCase() !== 'completed');
        if (activeTab === 'Completed') return tasks.filter(t => (t.status || '').toLowerCase() === 'completed');
        
        const today = startOfDay(new Date());
        return tasks.filter(t => {
            const isCompleted = (t.status || '').toLowerCase() === 'completed';
            if (isCompleted) return false;
            
            const dueRaw = t.due_date_iso || t.due_date;
            if (!dueRaw) return false;
            const due = parseTaskDueDate(dueRaw);
            if (!due) return false;
            const dueDay = startOfDay(due);
            if (activeTab === 'Overdue') {
                return isPast(dueDay) && !isSameDay(dueDay, today);
            }
            if (activeTab === 'Today') return isSameDay(dueDay, today);
            if (activeTab === 'Upcoming') {
                return isFuture(dueDay) && !isSameDay(dueDay, today);
            }
            return false;
        });
    };

    return (
        <div className="min-h-screen bg-page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Team tasks</h1>
                    <p className="page-subtitle">Work assigned across the team</p>
                </div>
                <button onClick={() => setShowCreate(true)} className="btn btn-primary">
                    <Plus size={14} /> Add task
                </button>
            </div>

            {showCreate && (
                <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setShowCreate(false)}>
                    <div className="bg-surface rounded-xl shadow-2xl border border-border w-full max-w-md" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
                            <h3 className="text-base font-semibold text-primary">Assign a task</h3>
                            <button onClick={() => setShowCreate(false)} aria-label="Close" className="text-muted hover:text-primary"><X size={18} /></button>
                        </div>
                        <form onSubmit={handleCreate} className="p-5 space-y-3">
                            <input required placeholder="Task title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
                                className="input w-full" />
                            <select required value={form.assignee_id} onChange={e => setForm({ ...form, assignee_id: e.target.value })}
                                className="input w-full">
                                <option value="">Assign to</option>
                                {teamMembers.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                            </select>
                            <input required type="date" value={form.due_date} onChange={e => setForm({ ...form, due_date: e.target.value })}
                                className="input w-full" />
                            <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })}
                                className="input w-full">
                                <option value="low">Low priority</option>
                                <option value="medium">Medium priority</option>
                                <option value="high">High priority</option>
                            </select>
                            <button type="submit" disabled={creating}
                                className="btn btn-primary w-full disabled:opacity-50">
                                {creating ? 'Assigning…' : 'Assign task'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            <div className="page-body">
                <Tabs
                    label="Task list"
                    tabs={['all', 'Overdue', 'Today', 'Upcoming', 'Completed'].map((id) => ({ id, label: id === 'all' ? 'All open' : id }))}
                    value={activeTab}
                    onChange={setActiveTab}
                    className="border-b border-border"
                />

                <div className="panel mt-4 overflow-x-auto">
                    {loading ? (
                        <p role="status" className="px-5 py-12 text-[13px] text-muted">Loading tasks…</p>
                    ) : getTasksForTab().length === 0 ? (
                        <p className="px-5 py-12 text-[13px] text-muted">No tasks here. Use Add task to assign one to your team.</p>
                    ) : (
                        <ul className="divide-y divide-border-subtle min-w-[600px]">
                            {getTasksForTab().map((task) => {
                                const isCompleted = (task.status || '').toLowerCase() === 'completed';
                                const priority = task.priority ? String(task.priority).toLowerCase() : '';
                                return (
                                    <li key={task.id} className="flex min-h-[52px] items-center gap-4 px-5 py-2 hover:bg-surface-elevated">
                                        <button
                                            type="button"
                                            onClick={() => toggleTask(task.id)}
                                            aria-label={isCompleted ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
                                            className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border ${isCompleted
                                                ? 'bg-ink border-ink text-white' : 'border-border-strong hover:border-accent text-transparent bg-surface'}`}
                                        >
                                            <Check size={11} strokeWidth={3} />
                                        </button>
                                        <div className={`min-w-0 flex-1 ${isCompleted ? 'opacity-60' : ''}`}>
                                            <p className={`truncate text-sm font-medium text-primary ${isCompleted ? 'line-through' : ''}`}>{task.title}</p>
                                            {task.assigned_to && <p className="text-[13px] text-muted truncate">Assigned to {task.assigned_to}</p>}
                                        </div>
                                        {priority && (
                                            <span className={`badge ${priority === 'high' ? 'badge-error' : priority === 'medium' ? 'badge-warning' : 'badge-neutral'}`}>
                                                {priority === 'high' ? 'High' : priority === 'medium' ? 'Medium' : 'Low'}
                                            </span>
                                        )}
                                        <span className="w-28 shrink-0 text-right text-[13px] tabular-nums text-muted">
                                            {task.dueDate || task.due_date || 'No due date'}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                <p className="mt-3 text-[13px] text-muted">
                    {getTasksForTab().length} tasks shown. {Math.round(((tasks.filter(t => (t.status || '').toLowerCase() === 'completed').length) / (tasks.length || 1)) * 100)}% of all tasks are done.
                </p>
            </div>
        </div>
    );
}
