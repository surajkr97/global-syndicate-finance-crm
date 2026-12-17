'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

async function errorDetail(err) {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text());
      if (typeof parsed?.detail === 'string') return parsed.detail;
    } catch {
      return '';
    }
  }
  return typeof data?.detail === 'string' ? data.detail : '';
}

export default function CallRecordingPlayer({ call, className = '', autoLoad = false }) {
  const t = useT();
  const [src, setSrc] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const mounted = useRef(true);

  useEffect(() => () => { mounted.current = false; }, []);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/calls/${call.id}/recording`, { responseType: 'blob' });
      if (mounted.current) setSrc(URL.createObjectURL(res.data));
    } catch (err) {
      const detail = await errorDetail(err);
      if (mounted.current) setError(detail ? t(detail) : t('Could not load the recording. Try again.'));
    } finally {
      if (mounted.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (autoLoad && call?.has_recording) load();
  }, [autoLoad, call?.id]);

  if (!call?.has_recording) return null;

  if (src) {
    return (
      <audio controls autoPlay src={src} className={`h-9 w-64 max-w-full ${className}`} aria-label={t('Call recording')} />
    );
  }

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <button type="button" onClick={load} disabled={loading} className="btn btn-ghost h-8 px-2.5 text-[13px] gap-1.5">
        {loading ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" /> : <Play size={14} />}
        {t('Play recording')}
      </button>
      {error && <span role="alert" className="text-[13px] text-error">{error}</span>}
    </span>
  );
}
