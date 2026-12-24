'use client';

import { useState } from 'react';
import { Loader2, Paperclip } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

export function formatSize(bytes) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export default function EmailAttachments({ files }) {
  const t = useT();
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  if (!files?.length) return null;

  const open = async (file) => {
    setBusyId(file.id);
    setError('');
    try {
      const res = await api.get(`/documents/download/${file.id}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', file.filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setError(t('This file could not be downloaded.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mt-2">
      <ul className="flex flex-wrap gap-2" aria-label={t('Attachments')}>
        {files.map((file) => (
          <li key={file.id}>
            <button type="button" onClick={() => open(file)} disabled={busyId === file.id}
              className="inline-flex items-center gap-1.5 max-w-[16rem] rounded-md border border-border bg-surface px-2 py-1 text-[13px] text-primary hover:bg-surface-elevated disabled:opacity-60">
              {busyId === file.id
                ? <Loader2 size={13} className="animate-spin shrink-0" aria-hidden="true" />
                : <Paperclip size={13} className="shrink-0 text-muted" aria-hidden="true" />}
              <span className="truncate">{file.filename}</span>
              <span className="text-muted shrink-0">{formatSize(file.file_size)}</span>
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-1 text-[13px] text-error">{error}</p>}
    </div>
  );
}
