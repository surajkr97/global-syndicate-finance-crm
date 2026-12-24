'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import StatementStrip from '../dashboard/StatementStrip';
import PageHead, { PageMessage, LoadingBlock } from '../insights/PageHead';
import { CALL_STATUSES } from '../calls/CallStatusPicker';
import UpdatedAgo from '../shared/UpdatedAgo';
import useAutoRefresh from '../shared/useAutoRefresh';

const CALL_STATUS_LABEL = Object.fromEntries(CALL_STATUSES);

const COLUMNS = [
    ['calls_made', 'Calls made'],
    ['emails_sent', 'Emails sent'],
    ['meetings_scheduled', 'Meetings scheduled'],
    ['meetings_completed', 'Meetings completed'],
    ['follow_ups_completed', 'Follow-ups completed'],
    ['leads_contacted', 'Leads contacted'],
    ['documents_received', 'Documents received'],
    ['files_progressed', 'Files progressed'],
    ['tasks_completed', 'Other tasks'],
];

const STATUS = {
    worked: ['Worked', 'badge-success'],
    on_leave: ['On leave', 'badge-warning'],
    sunday: ['Sunday', 'badge-neutral'],
    no_activity: ['No activity', 'badge-error'],
};
// Before 7 PM the day is not over, so no work yet is not bad news.
const NOTHING_YET = ['Nothing yet today', 'badge-neutral'];

function shiftDay(iso, days) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function longDay(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
        .format(new Date(Date.UTC(y, m - 1, d)));
}

// Times arrive on the Indian clock (…+05:30), so the wall time is read straight from the string.
const clock = (at) => (at ? at.slice(11, 16) : '');

function duration(seconds) {
    if (!seconds) return '';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m ? `${m}m ${s}s` : `${s}s`;
}

function DayList({ title, rows }) {
    if (!rows.length) return null;
    return (
        <div className="min-w-0">
            <h3 className="text-[13px] font-medium text-muted">{title} · {rows.length}</h3>
            <ul className="mt-1.5 divide-y divide-border-subtle rounded-md border border-border-subtle bg-surface">
                {rows.map((row, i) => (
                    <li key={i} className="flex gap-3 px-3 py-2 text-[13px]">
                        <span className="w-11 shrink-0 text-muted tabular-nums">{row.time}</span>
                        <span className="min-w-0 flex-1 text-primary">{row.main}</span>
                        {row.extra ? <span className="shrink-0 text-right text-muted">{row.extra}</span> : null}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function RepDay({ userId, day, refreshedAt, final }) {
    const t = useT();
    const [rep, setRep] = useState(null);
    const [state, setState] = useState('loading');
    const shown = useRef(null);

    useEffect(() => {
        let live = true;
        const key = `${userId}:${day}`;
        // A background refresh of the same rep and day keeps the list on screen while it loads.
        if (shown.current !== key) setState('loading');
        api.get(`/eod/${userId}`, { params: { date: day } })
            .then((res) => { if (live) { shown.current = key; setRep(res.data.rep); setState('ready'); } })
            .catch(() => { if (live && shown.current !== key) setState('failed'); });
        return () => { live = false; };
    }, [userId, day, refreshedAt]);

    if (state === 'loading') return <p className="text-[13px] text-muted">{t('Loading…')}</p>;
    if (state === 'failed' || !rep) return <p className="text-[13px] text-error">{t('This day could not be loaded.')}</p>;

    const items = rep.items;
    const lead = (row) => row.lead_name || '';
    const sections = [
        [t('Calls'), items.calls.map((c) => ({
            time: clock(c.at),
            main: [
                lead(c),
                c.call_status ? t(CALL_STATUS_LABEL[c.call_status]) : c.outcome && c.outcome !== 'initiated' ? c.outcome : '',
            ].filter(Boolean).join(' · ') || '—',
            extra: [
                c.direction === 'inbound' ? t('Received') : c.dialled ? t('Dialled') : t('Logged by hand'),
                c.same_call ? t('same call, counted once') : '',
                duration(c.duration_seconds),
            ].filter(Boolean).join(' · '),
        }))],
        [t('Emails sent'), items.emails.map((e) => ({ time: clock(e.at), main: e.subject, extra: lead(e) || e.to_email }))],
        [t('Meetings scheduled'), items.meetings_scheduled.map((m) => ({
            time: clock(m.at), main: m.subject, extra: [lead(m), m.meeting_type === 'physical' ? t('Physical') : m.meeting_type === 'virtual' ? t('Virtual') : ''].filter(Boolean).join(' · '),
        }))],
        [t('Meetings completed'), items.meetings_completed.map((m) => ({ time: clock(m.at), main: m.subject, extra: lead(m) }))],
        [t('Follow-ups completed'), items.follow_ups.map((f) => ({ time: clock(f.at), main: lead(f) || '—', extra: f.outcome || '' }))],
        [t('Documents received'), items.files_opened.map((f) => ({ time: clock(f.at), main: f.title }))],
        [t('Files progressed'), items.files_moved.map((f) => ({ time: clock(f.at), main: f.title, extra: `${f.from || '—'} → ${f.to || '—'}` }))],
        [t('Other tasks'), items.tasks.map((task) => ({ time: clock(task.at), main: task.title, extra: lead(task) }))],
    ].filter(([, rows]) => rows.length);

    if (!sections.length) return <p className="text-[13px] text-muted">{final ? t('No activity this day.') : t('Nothing yet today.')}</p>;
    return (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {sections.map(([title, rows]) => <DayList key={title} title={title} rows={rows} />)}
        </div>
    );
}

export default function EodReportsPage() {
    const t = useT();
    const [report, setReport] = useState(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [open, setOpen] = useState(null);
    const [refreshing, setRefreshing] = useState(false);
    const [at, setAt] = useState(null);

    const load = useCallback(async (day) => {
        setLoading(true);
        setFailed(false);
        setOpen(null);
        try {
            const res = await api.get('/eod', { params: day ? { date: day } : {} });
            setReport(res.data);
            setAt(Date.now());
        } catch {
            setFailed(true);
        } finally {
            setLoading(false);
        }
    }, []);

    // Same day again, in the background: the open rep stays open and a failure keeps the last figures.
    const refresh = useCallback(async () => {
        if (!report) return;
        setRefreshing(true);
        try {
            const res = await api.get('/eod', { params: { date: report.date } });
            setReport(res.data);
            setAt(Date.now());
        } catch {
            // "Updated … ago" keeps showing how old the figures are.
        } finally {
            setRefreshing(false);
        }
    }, [report]);

    useEffect(() => { load(); }, [load]);

    const isToday = Boolean(report?.ready && report.date === report.latest_ready_date);
    useAutoRefresh(refresh, { enabled: isToday, since: at });

    const title = t('EOD reports');
    const subtitle = t('What each sales rep did that day. Live today, final at 7 PM.');

    if (failed) {
        return (
            <div className="min-h-[calc(100vh-56px)] bg-page">
                <PageHead title={title} subtitle={subtitle} />
                <PageMessage title={t('EOD reports could not be loaded')} body={t('Check your connection and try again.')} action={t('Try again')} onAction={() => load(report?.date)} />
            </div>
        );
    }
    if (!report) return <div className="min-h-[calc(100vh-56px)] bg-page"><PageHead title={title} subtitle={subtitle} /><LoadingBlock /></div>;

    const day = report.date;
    const latest = report.latest_ready_date;
    const summary = report.summary;
    const reps = report.reps || [];

    const controls = (
        <>
            <button type="button" className="btn btn-secondary" onClick={() => load(shiftDay(day, -1))} disabled={loading} aria-label={t('Previous day')}>
                <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <input
                type="date"
                className="input w-auto"
                value={day}
                max={latest}
                onChange={(e) => e.target.value && load(e.target.value)}
                aria-label={t('Pick a day')}
            />
            <button type="button" className="btn btn-secondary" onClick={() => load(shiftDay(day, 1))} disabled={loading || day >= latest} aria-label={t('Next day')}>
                <ChevronRight size={16} aria-hidden="true" />
            </button>
        </>
    );

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <PageHead title={title} subtitle={subtitle}>{controls}</PageHead>

            <div className="page-body space-y-5">
                {!report.ready ? (
                    <div className="panel px-6 py-10 text-center">
                        <p className="text-[14px] text-muted">{t('This day has not started yet.')}</p>
                        <button type="button" className="btn btn-secondary mt-4" onClick={() => load(latest)}>{t('Open today')}</button>
                    </div>
                ) : (
                    <>
                        <StatementStrip
                            title={longDay(day)}
                            asOf={isToday ? (
                                <>
                                    {report.final ? t('Final, 7 PM') : t('Live, so far today')}
                                    {' · '}
                                    <UpdatedAgo at={at} onRefresh={refresh} busy={refreshing} />
                                </>
                            ) : null}
                            items={[
                                { key: 'worked', label: t('Worked'), value: summary.worked },
                                { key: 'leave', label: t('On leave'), value: summary.on_leave },
                                report.is_sunday
                                    ? { key: 'sunday', label: t('Sunday off'), value: summary.sunday }
                                    : report.final
                                        ? { key: 'idle', label: t('No activity'), value: summary.no_activity, tone: summary.no_activity > 0 ? 'error' : undefined }
                                        : { key: 'idle', label: t('Nothing yet'), value: summary.no_activity },
                            ]}
                        />

                        <section className="panel">
                            <div className="panel-head"><h2 className="text-[15px] font-semibold text-primary">{t('Each sales rep')}</h2></div>
                            {reps.length === 0 ? (
                                <p className="px-5 py-10 text-center text-[14px] text-muted">{t('No sales reps to show.')}</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-[14px]">
                                        <thead>
                                            <tr className="border-b border-border bg-surface-elevated text-[12px] font-medium text-muted">
                                                <th className="h-10 min-w-[180px] pl-5 pr-3 font-medium">{t('Sales rep')}</th>
                                                <th className="px-3 font-medium">{t('Status')}</th>
                                                {COLUMNS.map(([key, label]) => (
                                                    <th key={key} className="min-w-[84px] px-3 py-2 text-right align-bottom font-medium leading-tight">{t(label)}</th>
                                                ))}
                                                <th className="w-10 pr-5"><span className="sr-only">{t('Show the day')}</span></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border-subtle">
                                            {reps.map((rep) => {
                                                const expanded = open === rep.user_id;
                                                const [statusLabel, badge] = !report.final && rep.status === 'no_activity'
                                                    ? NOTHING_YET
                                                    : STATUS[rep.status] || STATUS.no_activity;
                                                const toggle = () => setOpen(expanded ? null : rep.user_id);
                                                return (
                                                    <Fragment key={rep.user_id}>
                                                        <tr onClick={toggle} className="h-[52px] cursor-pointer hover:bg-surface-elevated">
                                                            <td className="pl-5 pr-3 py-2">
                                                                <button type="button" aria-expanded={expanded} onClick={(e) => { e.stopPropagation(); toggle(); }} className="text-left font-medium text-primary hover:text-accent">
                                                                    {rep.name}
                                                                </button>
                                                                <div className="text-[12px] text-muted">
                                                                    {[rep.teams.join(', '), rep.is_active ? '' : t('No longer working here')].filter(Boolean).join(' · ')}
                                                                </div>
                                                            </td>
                                                            <td className="px-3">
                                                                <span className={`badge ${badge}`}>{t(statusLabel)}</span>
                                                                {rep.status === 'worked' && rep.on_leave ? <div className="mt-1 text-[12px] text-muted">{t('Also on leave')}</div> : null}
                                                            </td>
                                                            {COLUMNS.map(([key]) => (
                                                                <td key={key} className="px-3 text-right text-secondary tabular-nums">{rep.counts[key]}</td>
                                                            ))}
                                                            <td className="pr-5 text-right"><ChevronRight size={16} className={`inline-block text-muted ${expanded ? 'rotate-90' : ''}`} aria-hidden="true" /></td>
                                                        </tr>
                                                        {expanded && (
                                                            <tr className="bg-surface-elevated">
                                                                <td colSpan={COLUMNS.length + 3} className="px-5 py-4">
                                                                    <RepDay userId={rep.user_id} day={day} refreshedAt={at} final={report.final} />
                                                                </td>
                                                            </tr>
                                                        )}
                                                    </Fragment>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                    </>
                )}
            </div>
        </div>
    );
}
