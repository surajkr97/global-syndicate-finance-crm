'use client';

import { useState, useRef } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { Upload, X, Image, Video, FileText, Loader2 } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';
import Segmented from '../../components/ui/Segmented';
import { roleLabel } from '../../lib/chatFormat.cjs';

const CATEGORIES = ['Bug', 'UI Issue', 'Feature Request', 'Performance', 'Other'];
const MAX_FILES = 5;
const MAX_FILE_SIZE_MB = 10;

export default function ReportBugPage() {
    const { user } = useAuth();
    const t = useT();
    const fileInputRef = useRef(null);
    const [message, setMessage] = useState('');
    const [category, setCategory] = useState('Bug');
    const [files, setFiles] = useState([]);
    const [submitting, setSubmitting] = useState(false);
    const [result, setResult] = useState(null); // { type: 'success' | 'error', message: '' }

    const handleFileSelect = (e) => {
        const selected = Array.from(e.target.files || []);
        const combined = [...files];

        for (const f of selected) {
            if (combined.length >= MAX_FILES) break;
            if (f.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
                setResult({ type: 'error', message: `"${f.name}" is over ${MAX_FILE_SIZE_MB} MB.` });
                return;
            }
            combined.push(f);
        }

        setFiles(combined);
        e.target.value = '';
    };

    const removeFile = (index) => {
        setFiles(prev => prev.filter((_, i) => i !== index));
    };

    const getFileIcon = (type) => {
        if (type.startsWith('image/')) return <Image size={14} className="text-muted" aria-hidden="true" />;
        if (type.startsWith('video/')) return <Video size={14} className="text-muted" aria-hidden="true" />;
        return <FileText size={14} className="text-muted" aria-hidden="true" />;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!message.trim() || message.trim().length < 10) {
            setResult({ type: 'error', message: 'Write at least 10 characters about the problem.' });
            return;
        }

        setSubmitting(true);
        setResult(null);

        try {
            const formData = new FormData();
            formData.append('message', message.trim());
            formData.append('category', category);
            files.forEach(f => formData.append('files', f));

            await api.post('/bug-report', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });

            setResult({ type: 'success', message: 'Thanks. Your report was sent and we will look into it.' });
            setMessage('');
            setCategory('Bug');
            setFiles([]);
        } catch (err) {
            const detail = err.response?.data?.detail || 'Could not send the report. Try again.';
            setResult({ type: 'error', message: detail });
        } finally {
            setSubmitting(false);
        }
    };

    const LABEL = 'block text-[13px] font-medium text-primary mb-1.5';

    return (
        <div className="min-h-full bg-page">
            <header className="page-header">
                <div>
                    <h1 className="page-title">{t('Report a bug')}</h1>
                    <p className="page-subtitle">{t('Tell us what broke or what you would like changed')}</p>
                </div>
            </header>

            <div className="page-body max-w-3xl">
                <form onSubmit={handleSubmit} className="panel">
                    <div className="space-y-5 p-5">
                        <div>
                            <span className={LABEL}>{t('Type')}</span>
                            <Segmented
                                label={t('Type')}
                                value={category}
                                onChange={setCategory}
                                options={CATEGORIES.map((c) => ({ id: c, label: t(c) }))}
                                className="flex-wrap"
                            />
                        </div>

                        <label className="block">
                            <span className={LABEL}>{t('What happened?')}</span>
                            <textarea
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                                rows={6}
                                maxLength={5000}
                                placeholder={t('What were you doing, what did you expect, and what happened instead?')}
                                className="input w-full resize-y py-2"
                                required
                                minLength={10}
                            />
                            <span className="mt-1 block text-xs text-muted tabular-nums">{message.length} / 5000</span>
                        </label>

                        <div>
                            <span className={LABEL}>{t('Screenshots or recordings (optional)')}</span>
                            <input
                                ref={fileInputRef}
                                type="file"
                                multiple
                                accept="image/*,video/*"
                                onChange={handleFileSelect}
                                className="hidden"
                            />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={files.length >= MAX_FILES}
                                className="flex w-full flex-col items-center gap-1.5 rounded-md border border-dashed border-border px-4 py-5 text-[13px] text-muted hover:border-accent hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <Upload size={18} aria-hidden="true" />
                                {files.length >= MAX_FILES
                                    ? t('You have added the most files allowed')
                                    : `${t('Add files')} · ${t('up to')} ${MAX_FILES}, ${MAX_FILE_SIZE_MB} MB ${t('each')}`}
                            </button>

                            {files.length > 0 && (
                                <ul className="mt-3 divide-y divide-border-subtle rounded-md border border-border-subtle">
                                    {files.map((file, index) => (
                                        <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 px-3 py-2">
                                            <span className="flex min-w-0 items-center gap-2.5">
                                                {getFileIcon(file.type)}
                                                <span className="truncate text-sm text-primary">{file.name}</span>
                                                <span className="shrink-0 text-xs text-muted tabular-nums">{(file.size / 1024 / 1024).toFixed(1)} MB</span>
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => removeFile(index)}
                                                aria-label={`${t('Remove')} ${file.name}`}
                                                className="rounded p-1 text-muted hover:text-error"
                                            >
                                                <X size={14} aria-hidden="true" />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <p className="text-[13px] text-muted">
                            {t('Sent as')} {user?.full_name || user?.email} · {t(roleLabel(user?.role))}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 border-t border-border-subtle bg-surface-elevated px-5 py-3">
                        <button
                            type="submit"
                            disabled={submitting || message.trim().length < 10}
                            className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {submitting && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
                            {submitting ? t('Sending…') : t('Send report')}
                        </button>
                        {result && (
                            <p role={result.type === 'error' ? 'alert' : 'status'}
                               className={`text-[13px] ${result.type === 'error' ? 'text-error' : 'text-success'}`}>
                                {t(result.message)}
                            </p>
                        )}
                    </div>
                </form>
            </div>
        </div>
    );
}
