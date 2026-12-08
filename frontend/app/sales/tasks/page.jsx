'use client';

import { useState, useEffect } from 'react';
import { CornerDownRight, Plus, Check } from 'lucide-react';
import Tabs from '../../../components/ui/Tabs';
import api from '../../../services/api';
import TaskModal from '../../../components/leads/TaskModal';
import { isPast, isSameDay, isFuture, startOfDay } from 'date-fns';
import { parseTaskDueDate } from '../../../lib/taskDue';

export default function TasksPage() {
    const [mounted, setMounted] = useState(false);
    const [activeTab, setActiveTab] = useState('Today');
    const [tasks, setTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [loadError, setLoadError] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    const fetchTasks = async () => {
        setLoading(true);
        setLoadError(false);
        try {
            const res = await api.get('/tasks/list');
            const raw = res.data?.items ?? res.data;
            setTasks(Array.isArray(raw) ? raw : []);
        } catch (err) {
            console.error(err);
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchTasks();
    }, []);

    const toggleTask = async (id, currentStatus) => {
        try {
            const newStatus = currentStatus === 'Completed' ? 'Pending' : 'Completed';
            await api.put(`/tasks/${id}`, { status: newStatus });
            await fetchTasks(); // ensure UI matches backend before any user refresh
        } catch (err) {
            console.error("Failed to toggle task", err);
            const detail = err.response?.data?.detail;
            alert(typeof detail === 'object' ? JSON.stringify(detail) : (detail || "We could not update this task. Try again."));
        }
    };

    const getTasksForTab = () => {
        if (!tasks.length) return [];
        const today = startOfDay(new Date());

        return tasks.filter(t => {
            const isCompleted = (t.status || '').toLowerCase() === 'completed';
            
            if (activeTab === 'Completed') {
                return isCompleted;
            }
            
            if (isCompleted) {
                return false;
            }
            
            const dueRaw = t.due_date_iso || t.due_date || null;
            if (!dueRaw) {
                return activeTab === 'Upcoming';
            }
            const dueDate = parseTaskDueDate(dueRaw);
            if (!dueDate) {
                return false;
            }
            const dueDay = startOfDay(dueDate);

            if (activeTab === 'Overdue') {
                return isPast(dueDay) && !isSameDay(dueDay, today);
            }
            if (activeTab === 'Today') {
                return isSameDay(dueDay, today);
            }
            if (activeTab === 'Upcoming') {
                return isFuture(dueDay) && !isSameDay(dueDay, today);
            }
            return false;
        });
    };

    const getRelativeTaskDate = (task) => {
        const dueRaw = task.due_date_iso;
        if (!dueRaw) return task.dueDate || "No due date";
        
        const dueDate = parseTaskDueDate(dueRaw);
        if (!dueDate) return task.dueDate;
        
        const today = startOfDay(new Date());
        const dueDay = startOfDay(dueDate);
        
        const diffTime = dueDay.getTime() - today.getTime();
        const diffDays = Math.round(diffTime / (1000 * 3600 * 24));
        
        if (diffDays === 0) return "Today";
        if (diffDays === 1) return "Tomorrow";
        if (diffDays < 0) return `${Math.abs(diffDays)} days ago`;
        
        return dueDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    };

    const visible = getTasksForTab();
    const tabs = ['Overdue', 'Today', 'Upcoming', 'Completed'].map((id) => ({ id, label: id }));
    const EMPTY = {
        Overdue: 'Nothing is overdue.',
        Today: 'No tasks due today.',
        Upcoming: 'No upcoming tasks. Add one with New task.',
        Completed: 'No completed tasks yet.',
    };

    if (loading || !mounted) {
        return (
            <div className="min-h-[calc(100vh-56px)] bg-page">
                <div className="page-header"><h1 className="page-title">Tasks</h1></div>
                <p className="page-body text-[13px] text-muted" role="status">Loading tasks…</p>
            </div>
        );
    }

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-12">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Tasks</h1>
                    <p className="page-subtitle">Overdue, due today and coming up</p>
                </div>
                <button onClick={() => setIsModalOpen(true)} className="btn btn-primary">
                    <Plus size={14} strokeWidth={2.25} /> New task
                </button>
            </div>

            <div className="page-body">
                <Tabs
                    label="Task list"
                    tabs={tabs}
                    value={activeTab}
                    onChange={setActiveTab}
                    className="border-b border-border"
                />

                <div className="mt-4 panel">
                    {loadError && (
                        <p role="alert" className="px-5 py-4 text-[13px] text-error">
                            We could not load your tasks. Refresh the page to try again.
                        </p>
                    )}
                    <ul className="divide-y divide-border-subtle">
                        {visible.map((task) => {
                            const done = (task.status || '').toLowerCase() === 'completed';
                            const dueTone = activeTab === 'Overdue' ? 'text-error' : activeTab === 'Today' ? 'text-success' : 'text-muted';
                            return (
                                <li
                                    key={task.id}
                                    className={`flex min-h-[52px] items-center gap-4 px-5 py-2 hover:bg-surface-elevated ${task.isChild ? 'pl-12' : ''}`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => toggleTask(task.id, task.status)}
                                        aria-label={done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
                                        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border ${done
                                            ? 'bg-ink border-ink text-white'
                                            : 'bg-surface border-border-strong hover:border-accent text-transparent'}`}
                                    >
                                        <Check size={11} strokeWidth={3} />
                                    </button>

                                    <div className={`min-w-0 flex-1 ${done ? 'opacity-60' : ''}`}>
                                        <p className={`flex items-center gap-2 text-sm font-medium text-primary ${done ? 'line-through' : ''}`}>
                                            {task.isChild && <CornerDownRight size={12} className="text-muted" aria-hidden="true" />}
                                            <span className="truncate">{task.title}</span>
                                        </p>
                                        <p className="text-[13px] text-muted truncate">
                                            {task.entity ? `${task.entityType === 'Lead' ? 'Lead' : 'Client'}: ${task.entity}` : ''}
                                            {task.entity && task.assignedBy ? '. ' : ''}
                                            {task.assignedBy === 'manager' ? 'Assigned by your manager' : task.assignedBy === 'self' ? 'Added by you' : ''}
                                        </p>
                                    </div>

                                    <span className={`shrink-0 text-[13px] tabular-nums ${dueTone}`}>{getRelativeTaskDate(task)}</span>
                                </li>
                            );
                        })}
                    </ul>

                    {visible.length === 0 && !loadError && (
                        <p className="px-5 py-12 text-[13px] text-muted">{EMPTY[activeTab]}</p>
                    )}
                </div>
            </div>
            <TaskModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                onRefresh={fetchTasks}
            />
        </div>
    );
}
