'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';

const CRM_FIELDS = [
  ['name', 'Name'],
  ['phone', 'Phone'],
  ['email', 'Email'],
  ['company', 'Company'],
  ['source', 'Source'],
  ['service_type', 'Service type'],
  ['website', 'Website'],
  ['industry', 'Industry'],
  ['linkedin_url', 'LinkedIn'],
];

const NEW_FIELD = '__new__';

function apiDetail(err, fallback) {
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}

function fieldKey(name, taken) {
  const base = (name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'field')
    .replace(/^(\d)/, 'f_$1')
    .slice(0, 44);
  let key = base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}_${n}`;
  return key;
}

function prettyHeader(header) {
  const text = header.replace(/[_?]+/g, ' ').trim();
  return text ? text[0].toUpperCase() + text.slice(1) : header;
}

export default function SheetColumnMatching({ sheet, onSaved }) {
  const t = useT();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [headers, setHeaders] = useState([]);
  const [examples, setExamples] = useState({});
  const [columns, setColumns] = useState({});
  const [savedOnce, setSavedOnce] = useState(false);
  const [fields, setFields] = useState(sheet.lead_fields || []);
  const [teamId, setTeamId] = useState(sheet.team_id ?? sheet.teams?.[0]?.id ?? '');
  const [creating, setCreating] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/import/sheets/columns');
      setHeaders(res.data.headers || []);
      setExamples(res.data.examples || {});
      setColumns(res.data.columns || {});
      setSavedOnce(Boolean(res.data.saved));
    } catch (err) {
      setError(apiDetail(err, t('Could not read the sheet.')));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load, sheet.url]);

  const choose = (header, target) => {
    setNotice(null);
    if (target === NEW_FIELD) {
      setCreating({ header, name: prettyHeader(header), type: 'text', busy: false, error: '' });
      return;
    }
    setColumns((prev) => {
      const next = { ...prev };
      if (target !== 'skip' && target !== 'notes') {
        for (const [other, value] of Object.entries(next)) {
          if (other !== header && value === target) next[other] = 'skip';
        }
      }
      next[header] = target;
      return next;
    });
  };

  const createField = async () => {
    const name = creating.name.trim();
    if (!name) return;
    setCreating((c) => ({ ...c, busy: true, error: '' }));
    try {
      const res = await api.post('/custom-fields', {
        entity_type: 'lead',
        name,
        field_key: fieldKey(name, new Set(fields.map((f) => f.key))),
        field_type: creating.type,
      });
      const made = { key: res.data.field_key, name: res.data.name, type: res.data.field_type };
      setFields((prev) => [...prev, made]);
      choose(creating.header, `cf:${made.key}`);
      setCreating(null);
    } catch (err) {
      setCreating((c) => ({ ...c, busy: false, error: apiDetail(err, t('Could not create the field.')) }));
    }
  };

  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await api.put('/import/sheets/mapping', {
        columns,
        team_id: teamId === '' ? null : Number(teamId),
      });
      setSavedOnce(true);
      setNotice({ kind: 'success', text: t('Column matching saved. The next sync uses it.') });
      onSaved(res.data);
    } catch (err) {
      setNotice({ kind: 'error', text: apiDetail(err, t('Could not save the column matching.')) });
    } finally {
      setSaving(false);
    }
  };

  const kept = headers.filter((h) => (columns[h] || 'skip') !== 'skip').length;

  return (
    <section className="panel">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="text-[16px] font-semibold text-primary">{t('Column matching')}</h2>
          <p className="text-[13px] text-muted mt-0.5">
            {t('Choose where each sheet column goes. Skipped columns are not imported. A CRM field takes one column; picking it again moves it.')}
          </p>
        </div>
        {!loading && !error && (
          <span className="text-[13px] text-muted tabular-nums">
            {t('{kept} of {total} columns kept').replace('{kept}', kept).replace('{total}', headers.length)}
          </span>
        )}
      </div>

      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-accent" aria-label={t('Loading')} />
        </div>
      )}

      {!loading && error && (
        <div className="flex flex-col items-start gap-3 px-5 py-6">
          <p className="text-[13px] text-error font-medium">{error}</p>
          <button type="button" onClick={load} className="btn btn-secondary">{t('Retry')}</button>
        </div>
      )}

      {!loading && !error && (
        <>
          {!savedOnce && (
            <p className="mx-5 mt-3 rounded-md bg-surface-elevated px-3 py-2 text-[13px] text-secondary">
              {t('Not saved yet. Until you save, the sync matches columns by their names only.')}
            </p>
          )}
          <label className="mx-5 mt-4 flex flex-wrap items-center gap-2 text-[14px] text-secondary">
            {t('New leads go to the Unassigned Pool of')}
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className="input w-auto min-w-[160px]"
            >
              {(sheet.teams || []).map((team) => (
                <option key={team.id} value={team.id}>{team.name}</option>
              ))}
            </select>
          </label>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="bg-surface-elevated border-y border-border text-[13px] text-muted">
                  <th className="pl-5 pr-3 h-10 font-normal">{t('Sheet column')}</th>
                  <th className="hidden sm:table-cell px-3 font-normal">{t('Example')}</th>
                  <th className="pl-3 pr-5 font-normal">{t('Goes to')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {headers.map((header) => {
                  const target = columns[header] || 'skip';
                  const sample = (examples[header] || []).join(' · ');
                  return (
                    <tr key={header} className={target === 'skip' ? 'text-muted' : ''}>
                      <td className="pl-5 pr-3 py-2 align-top">
                        <span className={`[overflow-wrap:anywhere] ${target === 'skip' ? '' : 'font-medium text-primary'}`}>
                          {header || <em>{t('(no header)')}</em>}
                        </span>
                        {sample && <span className="sm:hidden block mt-0.5 text-[13px] text-secondary [overflow-wrap:anywhere]">{sample}</span>}
                      </td>
                      <td className="hidden sm:table-cell px-3 py-2 align-top text-[13px] text-secondary max-w-[260px]">
                        {sample || <span className="text-muted">–</span>}
                      </td>
                      <td className="pl-3 pr-5 py-2 align-top min-w-[160px] sm:min-w-[220px]">
                        <select
                          aria-label={`${t('Goes to')}: ${header}`}
                          value={target}
                          onChange={(e) => choose(header, e.target.value)}
                          className="input"
                        >
                          <option value="skip">{t('Skip')}</option>
                          <optgroup label={t('CRM fields')}>
                            {CRM_FIELDS.map(([value, label]) => (
                              <option key={value} value={value}>{t(label)}</option>
                            ))}
                            <option value="notes">{t('Add to notes')}</option>
                          </optgroup>
                          <optgroup label={t('Extra lead fields')}>
                            {fields.map((f) => (
                              <option key={f.key} value={`cf:${f.key}`}>{f.name}</option>
                            ))}
                            <option value={NEW_FIELD}>{t('+ New field…')}</option>
                          </optgroup>
                        </select>
                        {creating?.header === header && (
                          <div className="mt-2 space-y-2 rounded-md border border-border p-3">
                            <input
                              value={creating.name}
                              onChange={(e) => setCreating((c) => ({ ...c, name: e.target.value }))}
                              aria-label={t('New field name')}
                              className="input"
                              maxLength={100}
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={creating.type}
                                onChange={(e) => setCreating((c) => ({ ...c, type: e.target.value }))}
                                aria-label={t('Field type')}
                                className="input w-auto"
                              >
                                <option value="text">{t('Text')}</option>
                                <option value="date">{t('Date')}</option>
                                <option value="number">{t('Number')}</option>
                              </select>
                              <button type="button" className="btn btn-primary" disabled={creating.busy || !creating.name.trim()} onClick={createField}>
                                {creating.busy ? <Loader2 size={14} className="animate-spin" aria-label={t('Loading')} /> : t('Create field')}
                              </button>
                              <button type="button" className="btn btn-ghost" onClick={() => setCreating(null)}>{t('Cancel')}</button>
                            </div>
                            {creating.error && <p className="text-[13px] text-error">{creating.error}</p>}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 px-5 py-4 border-t border-border">
            <button type="button" className="btn btn-primary" disabled={saving} onClick={save}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              {t('Save column matching')}
            </button>
            {notice && (
              <p role="status" className={`text-[13px] ${notice.kind === 'error' ? 'text-error' : 'text-success'}`}>{notice.text}</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
