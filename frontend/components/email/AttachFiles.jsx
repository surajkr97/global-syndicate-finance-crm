'use client';

import { useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { useT } from '../../contexts/LocaleContext';
import { formatSize } from './EmailAttachments';

export const MAX_FILES = 5;
export const MAX_BYTES = 7_000_000;
const ALLOWED = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.txt', '.csv', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx'];

function extension(name) {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot).toLowerCase();
}

export default function AttachFiles({ files, onChange, disabled }) {
  const t = useT();
  const input = useRef(null);
  const [error, setError] = useState('');

  const add = (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const blocked = picked.find((f) => !ALLOWED.includes(extension(f.name)));
    const next = [...files, ...picked.filter((f) => ALLOWED.includes(extension(f.name)))];
    const total = next.reduce((sum, f) => sum + f.size, 0);
    if (blocked) setError(`${blocked.name}: ${t('this type of file cannot be sent')}`);
    else if (next.length > MAX_FILES) setError(t('Attach at most 5 files'));
    else if (total > MAX_BYTES) setError(t('Files can be 7 MB in all'));
    else setError('');
    if (next.length <= MAX_FILES && total <= MAX_BYTES) onChange(next);
  };

  const remove = (index) => {
    setError('');
    onChange(files.filter((_, i) => i !== index));
  };

  return (
    <div>
      <input ref={input} type="file" multiple accept={ALLOWED.join(',')} className="sr-only" tabIndex={-1}
        aria-hidden="true" onChange={add} />
      <button type="button" onClick={() => input.current?.click()} disabled={disabled || files.length >= MAX_FILES}
        className="btn btn-secondary inline-flex items-center gap-1.5 disabled:opacity-50">
        <Paperclip size={14} aria-hidden="true" />
        {t('Attach files')}
      </button>
      <span className="ml-2 text-[13px] text-muted">{t('Up to 5 files, 7 MB in all')}</span>
      {files.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label={t('Files to send')}>
          {files.map((file, i) => (
            <li key={`${file.name}-${i}`} className="flex items-center gap-2 text-[13px]">
              <Paperclip size={13} className="shrink-0 text-muted" aria-hidden="true" />
              <span className="truncate text-primary">{file.name}</span>
              <span className="shrink-0 text-muted">{formatSize(file.size)}</span>
              <button type="button" onClick={() => remove(i)} disabled={disabled}
                aria-label={`${t('Remove')} ${file.name}`}
                className="shrink-0 rounded p-0.5 text-muted hover:text-primary hover:bg-surface-elevated">
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-1 text-[13px] text-error">{error}</p>}
    </div>
  );
}

export function emailForm(fields, files) {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') form.append(key, String(value));
  });
  files.forEach((file) => form.append('files', file, file.name));
  return form;
}
