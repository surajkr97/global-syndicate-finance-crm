'use client';

import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { useT } from '../../contexts/LocaleContext';

function dateText(iso) {
  try {
    return iso ? format(parseISO(iso), 'd MMM yyyy') : null;
  } catch {
    return iso;
  }
}

export default function LeadDetailsPanel({ lead, fieldDefs = [] }) {
  const t = useT();
  const lastContact = lead.last_contacted_at
    ? formatDistanceToNow(parseISO(lead.last_contacted_at), { addSuffix: true })
    : null;

  const facts = [
    [t('Phone'), lead.phone],
    [t('Email'), lead.email ? <a href={`mailto:${lead.email}`} className="text-accent hover:underline break-all">{lead.email}</a> : null],
    [t('Company'), lead.company],
    [t('Interested in'), lead.service_type],
    [t('Source'), lead.source || t('Direct')],
    ...fieldDefs
      .filter((f) => lead.custom_fields?.[f.field_key])
      .map((f) => [f.name, f.field_type === 'date' ? dateText(lead.custom_fields[f.field_key]) : lead.custom_fields[f.field_key]]),
    [t('Owner'), lead.assigned_to_id ? lead.assignee : <span className="badge badge-warning">{t('Open to anyone')}</span>],
    [t('Next follow-up'), dateText(lead.next_task)],
    [t('Last contacted'), lastContact],
    [t('Added on'), dateText(lead.created_at)],
    [t('Website'), lead.website],
    [t('Industry'), lead.industry],
    [t('LinkedIn'), lead.linkedin_url ? <a href={lead.linkedin_url} className="text-accent hover:underline break-all" target="_blank" rel="noreferrer">{lead.linkedin_url}</a> : null],
    [t('Lead number'), `#${lead.id}`],
  ].filter(([, value]) => value);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="text-[16px] font-semibold text-primary">{t('Lead details')}</h2>
      </div>
      <dl className="px-5 py-1">
        {facts.map(([label, value], i) => (
          <div key={`${i}-${label}`} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 py-2.5 border-b border-border-subtle last:border-b-0 text-[14px]">
            <dt className="text-muted">{label}</dt>
            <dd className="text-primary break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
