'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Loader2, Phone } from 'lucide-react';
import api from '../../services/api';
import { CallStatusBadge, CallDepartmentBadge } from '../calls/CallBadges';
import { useT } from '../../contexts/LocaleContext';

function toLocalInput(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localInputToIso(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export default function MeetingCallPanel({ parentType, parentId, onChanged, hideHistory }) {
  const parentKey = `${parentType}_id`;
  const t = useT();
  const [meetings, setMeetings] = useState([]);
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const [subject, setSubject] = useState('');
  const [startsAt, setStartsAt] = useState(toLocalInput());
  const [location, setLocation] = useState('');
  const [meetingType, setMeetingType] = useState('virtual');
  const [link, setLink] = useState('');
  const [completingId, setCompletingId] = useState(null);
  const [upcoming, setUpcoming] = useState([]);

  const [direction, setDirection] = useState('outbound');
  const [duration, setDuration] = useState('');
  const [outcome, setOutcome] = useState('');
  const [callNotes, setCallNotes] = useState('');
  const [calendar, setCalendar] = useState(null);

  const loadUpcoming = async () => {
    if (!parentId) return;
    try {
      const res = await api.get('/meetings', { params: { [parentKey]: parentId, status: 'scheduled' } });
      setUpcoming([...(res.data.items || [])].sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at))));
    } catch {
      setUpcoming([]);
    }
  };

  const load = async () => {
    if (!parentId) return;
    loadUpcoming();
    if (hideHistory) {
      setLoading(false);
      setMeetings([]);
      setCalls([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = { [parentKey]: parentId };
      const [mRes, cRes] = await Promise.all([
        api.get('/meetings', { params }),
        api.get('/calls', { params }),
      ]);
      setMeetings(mRes.data.items || []);
      setCalls(cRes.data.items || []);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Unable to load meetings and calls');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    api.get('/calendar').then((res) => setCalendar(res.data)).catch(() => setCalendar(null));
  }, [parentType, parentId, hideHistory]);

  const refresh = async () => {
    await load();
    if (onChanged) onChanged();
  };

  const handleMeeting = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const startsIso = localInputToIso(startsAt);
      if (!startsIso) {
        setError('Enter a valid meeting start time');
        return;
      }
      await api.post('/meetings', {
        subject,
        starts_at: startsIso,
        meeting_type: meetingType,
        conference_url: meetingType === 'virtual' ? link.trim() || null : null,
        location: meetingType === 'physical' ? location.trim() || null : null,
        [parentKey]: Number(parentId),
      });
      setSubject('');
      setLocation('');
      setLink('');
      setStartsAt(toLocalInput());
      await refresh();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not schedule meeting');
    } finally {
      setSaving(false);
    }
  };

  const completeMeeting = async (meetingId) => {
    setCompletingId(meetingId);
    setError(null);
    try {
      await api.patch(`/meetings/${meetingId}`, { status: 'completed' });
      await refresh();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : t('Could not update appointment.'));
    } finally {
      setCompletingId(null);
    }
  };

  const handleCall = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        direction,
        outcome: outcome || null,
        notes: callNotes || null,
        [parentKey]: Number(parentId),
      };
      if (duration !== '') {
        payload.duration_seconds = Number(duration);
      }
      await api.post('/calls', payload);
      setOutcome('');
      setCallNotes('');
      setDuration('');
      await refresh();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not log call');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'input';

  return (
    <div className="panel px-5 py-4 space-y-5">
      <h2 className="text-[16px] font-semibold text-primary">Meetings & calls</h2>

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
                <button
                  type="button"
                  onClick={() => completeMeeting(m.id)}
                  disabled={completingId === m.id}
                  className="btn btn-secondary disabled:opacity-50"
                >
                  {t('Mark completed')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!hideHistory && loading && (
        <p className="text-[13px] text-muted flex items-center gap-2">
          <Loader2 size={12} className="animate-spin" /> Loading activity…
        </p>
      )}

      {error && <p className="text-[13px] text-error">{typeof error === 'string' ? error : 'Something went wrong'}</p>}

      <form onSubmit={handleCall} className="space-y-2">
        <p className="text-[14px] font-medium text-primary">Log call</p>
        <label className="block">
          <span className="sr-only">Direction</span>
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
            className={inputClass}
          >
            <option value="outbound">Outbound</option>
            <option value="inbound">Inbound</option>
          </select>
        </label>
        <label className="block">
          <span className="sr-only">Duration in seconds</span>
          <input
            type="number"
            min="0"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder="Duration (seconds)"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="sr-only">Outcome</span>
          <input
            type="text"
            maxLength={255}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            placeholder="Outcome"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="sr-only">Call notes</span>
          <textarea
            rows={2}
            value={callNotes}
            onChange={(e) => setCallNotes(e.target.value)}
            placeholder="Notes"
            className={inputClass}
          />
        </label>
        <button
          type="submit"
          disabled={saving || !parentId}
          className="btn btn-primary disabled:opacity-50"
        >
          <Phone size={12} />
          {saving ? 'Saving…' : 'Log call'}
        </button>
      </form>

      <form onSubmit={handleMeeting} className="space-y-2 pt-3 border-t border-border-subtle">
        <p className="text-[14px] font-medium text-primary">Schedule meeting</p>
        {calendar && !calendar.connected && (
          <p className="text-[13px] text-muted">
            Saves in CRM only.{' '}
            <Link href="/settings/calendar" className="underline">Connect Google or Outlook</Link>
            {' '}to push site visits to your calendar.
          </p>
        )}
        {calendar?.connected && (
          <p className="text-[13px] text-muted">Also creating an event on {calendar.email}</p>
        )}
        <label className="block">
          <span className="sr-only">Subject</span>
          <input
            type="text"
            required
            maxLength={255}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="sr-only">Start time</span>
          <input
            type="datetime-local"
            required
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className={inputClass}
          />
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
              className={inputClass}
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
              className={inputClass}
            />
          </label>
        )}
        <button
          type="submit"
          disabled={saving || !parentId}
          className="btn btn-primary disabled:opacity-50"
        >
          <Calendar size={12} />
          {saving ? 'Saving…' : 'Schedule meeting'}
        </button>
      </form>

      {!hideHistory && !loading && meetings.length === 0 && calls.length === 0 && !error && (
        <p className="text-[13px] text-muted text-center py-2">No meetings or calls yet.</p>
      )}

      {!hideHistory && !loading && (meetings.length > 0 || calls.length > 0) && (
        <ul className="space-y-2 pt-2 border-t border-border-subtle">
          {calls.map((c) => (
            <li key={`call-${c.id}`} className="text-[13px] text-secondary flex flex-wrap items-center gap-1.5">
              <span className="font-medium capitalize">{c.direction} call</span>
              {c.duration_seconds != null ? ` · ${c.duration_seconds}s` : ''}
              {c.outcome ? ` · ${c.outcome}` : ''}
              <CallDepartmentBadge department={c.department} />
              <CallStatusBadge status={c.status} />
            </li>
          ))}
          {meetings.map((m) => (
            <li key={`meeting-${m.id}`} className="text-[13px] text-secondary flex flex-wrap items-center gap-1.5">
              <span className="font-medium">{m.subject}</span>
              {m.meeting_type && <span className="badge badge-neutral">{t(m.meeting_type === 'virtual' ? 'Virtual' : 'Physical')}</span>}
              <span>{t({ scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' }[m.status] || m.status)}</span>
              {m.calendar_synced ? <span>· {t('on calendar')}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
