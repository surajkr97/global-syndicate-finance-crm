'use client';

import { useCallback, useEffect, useState } from 'react';
import { Calendar, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

function toLocalInput(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localInputToIso(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export default function MeetingPanel({ parentType, parentId, onChanged, canWork = true }) {
  const t = useT();
  const parentKey = `${parentType}_id`;
  const [upcoming, setUpcoming] = useState([]);
  const [calendar, setCalendar] = useState(null);
  const [subject, setSubject] = useState('');
  const [startsAt, setStartsAt] = useState(toLocalInput());
  const [meetingType, setMeetingType] = useState('virtual');
  const [link, setLink] = useState('');
  const [location, setLocation] = useState('');
  const [saving, setSaving] = useState(false);
  const [completingId, setCompletingId] = useState(null);
  const [error, setError] = useState('');

  const loadUpcoming = useCallback(async () => {
    if (!parentId) return;
    try {
      const res = await api.get('/meetings', { params: { [parentKey]: parentId, status: 'scheduled' } });
      setUpcoming([...(res.data.items || [])].sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at))));
    } catch {
      setUpcoming([]);
    }
  }, [parentKey, parentId]);

  useEffect(() => {
    loadUpcoming();
    api.get('/calendar').then((res) => setCalendar(res.data)).catch(() => setCalendar(null));
  }, [loadUpcoming]);

  const changed = async () => {
    await loadUpcoming();
    if (onChanged) onChanged();
  };

  const schedule = async (e) => {
    e.preventDefault();
    const startsIso = localInputToIso(startsAt);
    if (!startsIso) {
      setError(t('Enter a valid meeting start time'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.post('/meetings', {
        subject,
        starts_at: startsIso,
        meeting_type: meetingType,
        conference_url: meetingType === 'virtual' ? link.trim() || null : null,
        location: meetingType === 'physical' ? location.trim() || null : null,
        [parentKey]: Number(parentId),
      });
      setSubject('');
      setLink('');
      setLocation('');
      setStartsAt(toLocalInput());
      await changed();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not schedule meeting'));
    } finally {
      setSaving(false);
    }
  };

  const complete = async (meetingId) => {
    setCompletingId(meetingId);
    setError('');
    try {
      await api.patch(`/meetings/${meetingId}`, { status: 'completed' });
      await changed();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not update appointment.'));
    } finally {
      setCompletingId(null);
    }
  };

  if (!canWork && upcoming.length === 0) return null;

  return (
    <section className="panel px-5 py-4 space-y-4">
      <h2 className="text-[16px] font-semibold text-primary">{t('Meeting')}</h2>

      {upcoming.length > 0 && (
        <div className="space-y-2">
          <p className="text-[14px] font-medium text-primary">{t('Upcoming meetings')}</p>
          <ul className="space-y-2">
            {upcoming.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-border-subtle px-3 py-2 text-[14px]">
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-primary">{m.subject}</span>
                  <span className="block text-[13px] text-muted">
                    {new Date(m.starts_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                    {m.meeting_type ? ` · ${t(m.meeting_type === 'virtual' ? 'Virtual' : 'Physical')}` : ''}
                    {m.meeting_type === 'physical' && m.location ? ` · ${m.location}` : ''}
                  </span>
                </span>
                {m.conference_url && (
                  <a href={m.conference_url} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
                    {t('Join')}
                  </a>
                )}
                {canWork && (
                  <button
                    type="button"
                    onClick={() => complete(m.id)}
                    disabled={completingId === m.id}
                    className="btn btn-secondary disabled:opacity-50"
                  >
                    {t('Mark completed')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {canWork && (
        <form onSubmit={schedule} className={`space-y-2 ${upcoming.length > 0 ? 'pt-3 border-t border-border-subtle' : ''}`}>
          <p className="text-[14px] font-medium text-primary">{t('Schedule meeting')}</p>
          {calendar?.connected && (
            <p className="text-[13px] text-muted">{t('Also adds it to your calendar')}</p>
          )}
          <label className="block">
            <span className="sr-only">{t('Subject')}</span>
            <input
              type="text"
              required
              maxLength={255}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={t('Subject')}
              className="input"
            />
          </label>
          <label className="block">
            <span className="sr-only">{t('Start time')}</span>
            <input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="input" />
          </label>
          <fieldset className="flex gap-4">
            <legend className="sr-only">{t('Meeting type')}</legend>
            {['virtual', 'physical'].map((kind) => (
              <label key={kind} className="inline-flex items-center gap-1.5 text-[14px] text-primary">
                <input
                  type="radio"
                  name={`meeting-type-${parentType}-${parentId}`}
                  value={kind}
                  checked={meetingType === kind}
                  onChange={() => setMeetingType(kind)}
                  className="accent-[var(--color-accent)]"
                />
                {t(kind === 'virtual' ? 'Virtual' : 'Physical')}
              </label>
            ))}
          </fieldset>
          {meetingType === 'virtual' ? (
            <label className="block">
              <span className="sr-only">{t('Meeting link')}</span>
              <input
                type="url"
                maxLength={500}
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder={t('Paste the Google Meet, Zoom or Teams link')}
                className="input"
              />
            </label>
          ) : (
            <label className="block">
              <span className="sr-only">{t('Location')}</span>
              <input
                type="text"
                maxLength={255}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder={t('Office or client address')}
                className="input"
              />
            </label>
          )}
          {error && <p role="alert" className="text-[13px] text-error">{error}</p>}
          <button type="submit" disabled={saving || !parentId} className="btn btn-primary disabled:opacity-50">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Calendar size={14} />}
            {t('Schedule meeting')}
          </button>
        </form>
      )}
    </section>
  );
}
